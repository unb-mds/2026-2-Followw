from datetime import UTC, datetime, timedelta
from functools import partial

from sigaa_client import (
    AuthenticationFailed,
    ClassroomGrade,
    SigaaError,
    Transcript,
)
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import CacheControl, Freshness, freshness
from api.db.enums import UserLevel
from api.db.models import User
from api.logger import log_parse_error
from api.modules.classrooms.repository import GradeResolution
from api.modules.me.repository import UserRepository
from api.modules.me.transcript import (
    TranscriptRepository,
    grades_by_classroom,
)
from api.modules.oauth.scopes import Scope
from api.schemas import normalize
from api.sync import Cached, Context, Sync
from api.sync.engine import ORIGIN_ERRORS

TRANSCRIPT_TTL = timedelta(days=7)


def stale_transcript(user: User | None) -> bool:
    return bool(
        user
        and user.level == UserLevel.GRADUACAO
        and freshness(user.transcript_synced_at, TRANSCRIPT_TTL) is Freshness.STALE
    )


async def _read_transcript(
    ctx: Context[None], registration: str
) -> tuple[datetime, Transcript]:
    cached = ctx.sync.transcript
    if cached and cached[0] == registration:
        return cached[1], cached[2]
    started_at = datetime.now(UTC)
    transcript = await ctx.client.documents.get_transcript(registration)
    ctx.sync.transcript = (registration, started_at, transcript)
    return started_at, transcript


async def resolve_grade_conflicts(
    ctx: Context[None], grades: list[ClassroomGrade], synced_at: datetime
) -> GradeResolution:
    conflicts = {
        (normalize(item.subject_code), item.semester): item.conflicting_grades
        for item in grades
        if item.conflicting_grades
    }
    if not conflicts:
        return GradeResolution()
    if not ctx.sync.access.allows(Scope.TRANSCRIPT):
        return GradeResolution(reasons={key: {"missing_scope"} for key in conflicts})
    user = await ctx.sync.db.read(partial(_user, ctx.sync.registration))
    if not user or user.level != UserLevel.GRADUACAO or not user.registration:
        return GradeResolution(
            reasons={key: {"ineligible_profile"} for key in conflicts}
        )
    try:
        if ctx.sync.transcript_error is not None:
            raise ctx.sync.transcript_error
        _, transcript = await _read_transcript(ctx, user.registration)
    except AuthenticationFailed:
        raise
    except ORIGIN_ERRORS:
        # A etapa da matriz ainda pode obter o histórico neste mesmo job.
        ctx.sync.pending_conflicts = (synced_at, conflicts)
        GradeResolution(
            reasons={key: {"transcript_unavailable"} for key in conflicts}
        ).log()
        raise
    return grades_by_classroom(transcript, conflicts)


async def sync_transcript(ctx: Context[None], *, sync_grades: bool = False) -> None:
    user = await ctx.sync.db.read(partial(_user, ctx.sync.registration))
    if user is None or not user.registration or not user.profile_synced_at:
        raise SigaaError("Perfil indisponível para sincronizar o histórico acadêmico.")
    if user.level != UserLevel.GRADUACAO or (
        not ctx.refresh and not stale_transcript(user)
    ):
        return
    started_at, transcript = await _read_transcript(ctx, user.registration)
    pending = ctx.sync.pending_conflicts
    await ctx.sync.db.write(
        lambda session: TranscriptRepository(session).save(
            user,
            transcript,
            started_at,
            sync_grades=sync_grades,
            pending_conflicts=pending,
        )
    )

    ctx.sync.pending_conflicts = None


async def sync_transcript_with_grades(ctx: Context[None]) -> None:
    """Variante em `TASKS` para agendar `sync_transcript` com fallback de menções."""
    await sync_transcript(ctx, sync_grades=True)


async def resolve_transcript(
    sync: Sync,
    user: User,
    *,
    profile_cache: CacheControl | None = None,
    sync_grades: bool = False,
) -> User:
    if user.level != UserLevel.GRADUACAO:
        return user
    task = sync_transcript_with_grades if sync_grades else sync_transcript
    # O primeiro perfil pode sair antes do PDF, salvo revalidação explícita.
    if profile_cache and not user.transcript_synced_at:
        if profile_cache.only_if_cached:
            return user
        if not profile_cache.no_cache and profile_cache.max_age is None:
            sync.schedule(task, None)
            return user

    async def load(session: AsyncSession) -> Cached[User] | None:
        current = await _user(sync.registration, session)
        if current is None or not current.transcript_synced_at:
            return None
        timestamp = current.transcript_synced_at
        return Cached(current, timestamp, freshness(timestamp, TRANSCRIPT_TTL))

    try:
        return await sync.resolve(task, None, load)
    except AuthenticationFailed:
        raise
    except ORIGIN_ERRORS as error:
        sync.transcript_error = error
        log_parse_error(error)
        if profile_cache and user.transcript_synced_at:
            profile_cache.served(user.transcript_synced_at)
        return user


async def _user(registration: str, session: AsyncSession) -> User | None:
    return await UserRepository(session).get_by_registration(registration)
