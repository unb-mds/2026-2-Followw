from datetime import UTC, datetime, timedelta
from functools import partial

from sigaa_client import AuthenticationFailed, SigaaError
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness, freshness
from api.db.enums import UserLevel
from api.db.models import User
from api.modules.me.repository import UserRepository
from api.modules.me.transcript import TranscriptRepository
from api.sync import Cached, Context, Sync
from api.sync.engine import ORIGIN_ERRORS

TRANSCRIPT_TTL = timedelta(days=7)


def stale_transcript(user: User | None) -> bool:
    return bool(
        user
        and user.level == UserLevel.GRADUACAO
        and freshness(user.transcript_synced_at, TRANSCRIPT_TTL) is Freshness.STALE
    )


async def sync_transcript(ctx: Context[None]) -> None:
    started_at = datetime.now(UTC)
    user = await ctx.sync.db.read(partial(_user, ctx.sync.registration))
    if user is None or not user.registration or not user.profile_synced_at:
        raise SigaaError("Perfil indisponível para sincronizar o histórico acadêmico.")
    if user.level != UserLevel.GRADUACAO or (
        not ctx.refresh and not stale_transcript(user)
    ):
        return
    transcript = await ctx.client.documents.get_transcript(user.registration)
    await ctx.sync.db.write(
        lambda session: TranscriptRepository(session).save(user, transcript, started_at)
    )


async def resolve_transcript(sync: Sync, user: User) -> None:
    if user.level != UserLevel.GRADUACAO:
        return

    async def load(session: AsyncSession) -> Cached[None] | None:
        current = await _user(sync.registration, session)
        if current is None or not current.transcript_synced_at:
            return None
        timestamp = current.transcript_synced_at
        return Cached(None, timestamp, freshness(timestamp, TRANSCRIPT_TTL))

    try:
        await sync.resolve(sync_transcript, None, load)
    except AuthenticationFailed:
        raise
    except ORIGIN_ERRORS:
        # A última gravação válida ainda pode ser consultada.
        pass


async def _user(registration: str, session: AsyncSession) -> User | None:
    return await UserRepository(session).get_by_registration(registration)
