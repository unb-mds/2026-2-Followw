from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends
from pydantic import BaseModel, ConfigDict
from sigaa_client import CurriculumWorkload, UserLevel
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import CacheControlDep, Freshness, freshness
from api.db.models import User
from api.modules.me.repository import UserRepository
from api.modules.me.transcript_sync import (
    stale_transcript,
    sync_transcript,
)
from api.modules.oauth import redaction
from api.modules.oauth.scopes import AccessPolicy, Scope, scoped
from api.modules.recommendations.repository import RecommendationRepository
from api.schemas import CourseRef, UnitRef, course_ref, unit_ref
from api.sync import Cached, Context, Sync, SyncDep
from api.sync.engine import ORIGIN_ERRORS

PROFILE_TTL = timedelta(hours=12)


class Workload(CurriculumWorkload):
    # Carga exigida por categoria na matriz do aluno.
    mandatory: int | None
    optional: int | None
    complementary: int | None


class UserProfile(BaseModel):
    """Perfil acadêmico do usuário."""

    model_config = ConfigDict(frozen=True)

    name: str
    registration: str
    photo: str | None
    email: str | None = None
    bio: str | None
    unit: UnitRef | None
    course: CourseRef | None
    entry_semester: str | None
    curriculum_sigaa_id: int | None = None
    curriculum_subject_codes: list[str] | None = None
    integralization: int | None
    workload: Workload | None
    # Carga horária máxima por período da matriz do aluno, em horas.
    period_max_workload: int | None
    ira: float | None = scoped(Scope.GRADES, "Índice de rendimento acadêmico.")
    mp: float | None = scoped(Scope.GRADES, "Média ponderada.")
    level: UserLevel


def profile_freshness(synced_at: datetime | None) -> Freshness:
    return freshness(synced_at, PROFILE_TTL)


async def sync_profile(ctx: Context[None]) -> None:
    started_at = datetime.now(UTC)
    profile = await ctx.client.profile.get_profile()
    await ctx.sync.db.write(
        lambda session: UserRepository(session).save_profile(
            profile, started_at, login=ctx.sync.registration
        )
    )


async def resolve_profile(sync: Sync) -> User:
    async def profile(session: AsyncSession) -> Cached[User] | None:
        user = await UserRepository(session).get_by_registration(sync.registration)
        if not user or not user.profile_synced_at:
            return None
        return Cached(
            user, user.profile_synced_at, profile_freshness(user.profile_synced_at)
        )

    return await sync.resolve(sync_profile, None, profile)


class ProfileService:
    def __init__(self, sync: SyncDep, cache: CacheControlDep) -> None:
        self._sync = sync
        self._cache = cache

    async def get_profile(self) -> UserProfile | dict[str, Any]:
        user = await resolve_profile(self._sync)
        timestamp = user.transcript_synced_at or user.profile_synced_at
        if user.level == UserLevel.GRADUACAO and not self._cache.only_if_cached:
            if timestamp and self._cache.revalidate(timestamp):
                try:
                    await self._sync.perform(sync_transcript, None, refresh=True)
                except ORIGIN_ERRORS:
                    # O perfil já está disponível.
                    pass
                else:
                    current = await self._sync.db.read(
                        lambda session: UserRepository(session).get_by_registration(
                            self._sync.registration
                        )
                    )
                    if current and current.profile_synced_at:
                        user = current
            elif user.transcript_synced_at and stale_transcript(user):
                self._sync.schedule(sync_transcript, None)
        return await self._sync.db.read(
            lambda session: profile_view(session, user, self._sync.access)
        )


async def profile_view(
    session: AsyncSession, user: User, access: AccessPolicy
) -> UserProfile | dict[str, Any]:
    assert user.registration and user.level
    if access.delegated:
        return redaction.profile(user, access)
    codes = (
        sorted(await RecommendationRepository(session).components(user.curriculum_id))
        if user.curriculum_id is not None
        else None
    )
    return UserProfile(
        name=user.name,
        registration=user.registration,
        photo=user.photo,
        email=user.email,
        bio=user.bio,
        unit=unit_ref(user.course.unit) if user.course else None,
        course=course_ref(user.course),
        entry_semester=user.entry_semester,
        curriculum_sigaa_id=user.curriculum.sigaa_id if user.curriculum else None,
        curriculum_subject_codes=codes,
        integralization=user.integralization,
        workload=_workload(user),
        period_max_workload=user.curriculum.period_max_workload
        if user.curriculum
        else None,
        ira=user.ira,
        mp=user.mp,
        level=UserLevel(user.level.value),
    )


def _workload(user: User) -> Workload | None:
    if not user.workload:
        return None
    curriculum = user.curriculum
    return Workload(
        **CurriculumWorkload.model_validate(user.workload).model_dump(),
        mandatory=curriculum and curriculum.required_workload,
        optional=curriculum and curriculum.optional_min_workload,
        complementary=curriculum and curriculum.complementary_min_workload,
    )


ProfileServiceDep = Annotated[ProfileService, Depends()]
