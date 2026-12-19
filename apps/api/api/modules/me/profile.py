from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends
from pydantic import BaseModel, ConfigDict
from sigaa_client import CurriculumWorkload, UserLevel
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import CacheControlDep, Freshness, freshness
from api.db.enums import UserLevel as AccountLevel
from api.db.models import Curriculum, User
from api.modules.me.projection import (
    Workload,
    WorkloadProjection,
    can_project_workload,
    workload_projection,
)
from api.modules.me.repository import UserRepository
from api.modules.me.subjects_repository import SubjectsRepository
from api.modules.me.transcript_sync import resolve_transcript
from api.modules.oauth import redaction
from api.modules.oauth.scopes import AccessPolicy, Scope, scoped
from api.modules.public_courses.repository import PublicCourseRepository
from api.modules.public_courses.service import select_curriculum
from api.schemas import CourseRef, UnitRef, course_ref, unit_ref
from api.sync import Cached, Context, Sync, SyncDep

PROFILE_TTL = timedelta(hours=12)
ENABLE_CURRICULUM_ESTIMATE = True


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
    transcript_synced_at: datetime | None = None
    curriculum_sigaa_id: int | None = None
    estimated_curriculum_sigaa_id: int | None = None
    curriculum_subject_codes: list[str] | None = None
    integralization: int | None
    workload: Workload | None
    workload_projection: WorkloadProjection | None = None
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

    async def resolve_user(self) -> User:
        user = await resolve_profile(self._sync)
        if self._sync.access.delegated:
            return user
        return await resolve_transcript(self._sync, user, profile_cache=self._cache)

    async def get_profile(self) -> UserProfile | dict[str, Any]:
        # O serviço de turmas também usa sync_profile quando ainda não há perfil.
        from api.modules.classrooms.service import (
            classrooms_freshness,
            grades_freshness,
            sync_classrooms,
            sync_grades,
        )

        user = await self.resolve_user()
        profile, can_project, has_current = await self._sync.db.read(
            lambda session: _build_profile(session, user, self._sync.access)
        )
        if (
            can_project
            and classrooms_freshness(user.classrooms_synced_at) is Freshness.STALE
        ):
            self._sync.schedule(sync_classrooms, None)
        if has_current and grades_freshness(user.grades_synced_at) is Freshness.STALE:
            self._sync.schedule(sync_grades, None)
        return profile


async def profile_view(
    session: AsyncSession, user: User, access: AccessPolicy
) -> UserProfile | dict[str, Any]:
    profile, _, _ = await _build_profile(session, user, access)
    return profile


async def student_curriculum(session: AsyncSession, user: User) -> Curriculum | None:
    """A previsão vale só para a leitura e nunca substitui a matriz do histórico."""
    if user.curriculum is not None:
        return user.curriculum
    if (
        not ENABLE_CURRICULUM_ESTIMATE
        or user.level != AccountLevel.GRADUACAO
        or not user.course
        or not user.entry_semester
    ):
        return None
    options = await PublicCourseRepository(session).list_curricula(user.course.id)
    return select_curriculum(options, user.entry_semester, user.course.shift)


async def _build_profile(
    session: AsyncSession, user: User, access: AccessPolicy
) -> tuple[UserProfile | dict[str, Any], bool, bool]:
    assert user.registration and user.level
    if access.delegated:
        return redaction.profile(user, access), False, False
    subjects = SubjectsRepository(session)
    matrix = await student_curriculum(session, user)
    curriculum = await subjects.curriculum(matrix.id) if matrix else None
    workload = profile_workload(user, matrix)
    can_project = can_project_workload(workload, curriculum)
    projection, has_current = await workload_projection(
        subjects, user, workload, curriculum
    )
    return (
        UserProfile(
            name=user.name,
            registration=user.registration,
            photo=user.photo,
            email=user.email,
            bio=user.bio,
            unit=unit_ref(user.course.unit) if user.course else None,
            course=course_ref(user.course),
            entry_semester=user.entry_semester,
            transcript_synced_at=user.transcript_synced_at,
            curriculum_sigaa_id=user.curriculum.sigaa_id if user.curriculum else None,
            estimated_curriculum_sigaa_id=matrix.sigaa_id
            if matrix and not user.curriculum
            else None,
            curriculum_subject_codes=sorted(curriculum.components)
            if curriculum
            else None,
            integralization=user.integralization,
            workload=workload,
            workload_projection=projection,
            period_max_workload=matrix.period_max_workload if matrix else None,
            ira=user.ira,
            mp=user.mp,
            level=UserLevel(user.level.value),
        ),
        can_project,
        has_current,
    )


def profile_workload(user: User, curriculum: Curriculum | None) -> Workload | None:
    if not user.workload:
        return None
    return Workload(
        **CurriculumWorkload.model_validate(user.workload).model_dump(),
        mandatory=curriculum and curriculum.mandatory_hours,
        optional=curriculum and curriculum.optional_min_workload,
        complementary=curriculum and curriculum.complementary_min_workload,
    )


ProfileServiceDep = Annotated[ProfileService, Depends()]
