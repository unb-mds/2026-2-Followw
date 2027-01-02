from collections.abc import AsyncIterator, Iterable, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Annotated, Literal, NamedTuple
from uuid import UUID

from fastapi import Depends
from pydantic import BaseModel, ConfigDict, Field
from sigaa_client import (
    AuthenticationFailed,
    Classroom,
    ClassroomNotFound,
    ClassroomTeachingPlan,
    Grade,
    MaterialFile,
    SigaaError,
    StatisticsShare,
    StudentSituation,
)
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.cache import Freshness, freshness
from api.db.enums import ClassroomRole, ClassroomStatus
from api.db.models import ClassroomParticipant, OwnLink, User
from api.modules.classrooms.repository import ClassroomRepository, GradeResolution
from api.modules.me.profile import sync_profile
from api.modules.me.repository import UserRepository
from api.modules.me.transcript_sync import resolve_grade_conflicts
from api.modules.oauth.scopes import Scope, insufficient_scope, scoped
from api.modules.recommendations.ranking import Component, subject_kind
from api.modules.recommendations.repository import RecommendationRepository
from api.schemas import (
    ClassroomOffer,
    CourseRef,
    ProfessorRef,
    UnitRef,
    UserSubject,
    course_ref,
    professor_refs,
    unit_ref,
)
from api.sync import Cached, Context, SyncDep
from api.sync.engine import ORIGIN_ERRORS, Task

CLASSROOMS_TTL = timedelta(hours=72)
# Detalhes das turmas atuais; os de semestres passados não mudam.
DETAILS_TTL = timedelta(hours=24)
MEMBERS_TTL = timedelta(hours=48)
# Enquanto a matrícula ainda ajusta as turmas.
MEMBERS_ENROLLMENT_PERIOD_TTL = timedelta(hours=6)


def details_ttl(link: OwnLink) -> timedelta | None:
    return DETAILS_TTL if link.row.current else None


def classrooms_freshness(synced_at: datetime | None) -> Freshness:
    return freshness(synced_at, CLASSROOMS_TTL)


def members_freshness(link: OwnLink, synced_at: datetime | None) -> Freshness:
    semester = link.row.classroom.semester
    if synced_at is not None and academic_calendar.members_frozen(semester, synced_at):
        return Freshness.FROZEN
    if academic_calendar.members_closed(semester):
        # Passada a tolerância do semestre, a lista vence até um sync depois dela.
        return Freshness.STALE
    if not link.row.current:
        return freshness(synced_at, None)
    adjusting = academic_calendar.enrollment_adjusting(semester)
    return freshness(
        synced_at, MEMBERS_ENROLLMENT_PERIOD_TTL if adjusting else MEMBERS_TTL
    )


def has_enrolled(shares: Iterable[StatisticsShare]) -> bool:
    return any(
        share.situation is StudentSituation.MATRICULADO and share.percentage > 0
        for share in shares
    )


def statistics_freshness(
    semester: str, synced_at: datetime | None, shares: Iterable[StatisticsShare]
) -> Freshness:
    if synced_at is None:
        return Freshness.STALE
    # FROZEN impediria até a revalidação explícita com no-cache.
    if academic_calendar.statistics_closed(semester, synced_at) or not has_enrolled(
        shares
    ):
        return Freshness.FRESH
    if academic_calendar.statistics_closed(semester):
        return Freshness.STALE
    return freshness(synced_at, DETAILS_TTL)


def teaching_plan_freshness(synced_at: datetime | None) -> Freshness:
    # Só `no-cache` revalida: o plano não vence por tempo.
    return freshness(synced_at, None)


def grades_freshness(synced_at: datetime | None) -> Freshness:
    # Não congela: a menção pode chegar ao relatório depois da consolidação.
    return freshness(synced_at, DETAILS_TTL)


def stale_classroom_tasks(link: OwnLink) -> list[Task[OwnLink]]:
    """As telas da turma que o sync do login revalida."""
    classroom = link.row.classroom
    stale: list[Task[OwnLink]] = []
    if members_freshness(link, classroom.members_synced_at) is Freshness.STALE:
        stale.append(sync_members)
    if (
        not link.row.current
        and statistics_freshness(
            classroom.semester,
            classroom.statistics_synced_at,
            (
                StatisticsShare.model_validate(item)
                for item in classroom.statistics or []
            ),
        )
        is Freshness.STALE
    ):
        stale.append(sync_statistics)
    if (
        link.row.current
        and teaching_plan_freshness(classroom.teaching_plan_synced_at)
        is Freshness.STALE
    ):
        stale.append(sync_teaching_plan)
    return stale


async def sync_classrooms(ctx: Context[None]) -> None:
    classrooms = await ctx.client.classrooms.list_classrooms()
    registration = ctx.sync.registration
    if await ctx.sync.db.read(partial(_user, registration)) is None:
        # As turmas penduram no usuário: sem perfil no cache, ele vem antes.
        await sync_profile(ctx)

    async def write(session: AsyncSession) -> None:
        # A inclusão de turma invalida as menções e precisa ser serializada com sync_grades.
        user = await UserRepository(session).get_by_registration(
            registration, for_update=True
        )
        assert user is not None
        await ClassroomRepository(session).save_classroom_participants(
            user, classrooms, datetime.now(UTC), refresh=ctx.refresh
        )

    await ctx.sync.db.write(write)


async def sync_members(ctx: Context[OwnLink]) -> None:
    link = ctx.target
    members = await ctx.client.classrooms.list_classroom_members(
        link.front_end_id, allow_missing_faculty=ctx.sync.retry
    )
    await ctx.sync.db.write(
        lambda session: ClassroomRepository(session).save_members(
            link.row.classroom_id, members, datetime.now(UTC)
        )
    )


async def sync_statistics(ctx: Context[OwnLink]) -> None:
    link = ctx.target
    shares = await ctx.client.classrooms.get_classroom_statistics(link.front_end_id)
    await ctx.sync.db.write(
        lambda session: ClassroomRepository(session).save_statistics(
            link.row.classroom_id, shares, datetime.now(UTC)
        )
    )


async def sync_teaching_plan(ctx: Context[OwnLink]) -> None:
    link = ctx.target
    plan = await ctx.client.classrooms.get_classroom_teaching_plan(link.front_end_id)
    await ctx.sync.db.write(
        lambda session: ClassroomRepository(session).save_teaching_plan(
            link.row.classroom_id, plan, datetime.now(UTC)
        )
    )


class PendingGradeConflicts(SigaaError):
    """O relatório foi salvo, mas falta confirmar as menções conflitantes."""


async def sync_grades(ctx: Context[None]) -> None:
    grades = await ctx.client.classrooms.list_grades()
    synced_at = datetime.now(UTC)

    async def write(session: AsyncSession) -> None:
        user = await UserRepository(session).get_by_registration(
            ctx.sync.registration, for_update=True
        )
        assert user is not None
        if user.grades_synced_at and user.grades_synced_at >= synced_at:
            return
        await ClassroomRepository(session).save_grades(
            user,
            grades,
            synced_at if resolved is not None else None,
            resolved or GradeResolution(),
        )

    resolved = None
    try:
        resolved = await resolve_grade_conflicts(ctx, grades, synced_at)
    except AuthenticationFailed:
        raise
    except ORIGIN_ERRORS as error:
        await ctx.sync.db.write(write)
        raise PendingGradeConflicts(
            "Histórico indisponível para confirmar menções."
        ) from error
    await ctx.sync.db.write(write)


class ClassroomMember(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    registration: str
    photo: str | None = None
    email: str | None = None
    course: CourseRef | None = None
    unit: UnitRef | None = None


class ClassroomMembers(BaseModel):
    model_config = ConfigDict(frozen=True)

    students: list[ClassroomMember]
    monitors: list[ClassroomMember]
    professors: list[ProfessorRef]


class Student(NamedTuple):
    registration: str
    name: str
    photo: str | None


class ParticipantSubject(UserSubject):
    # Tipo na matriz gravada do aluno; nulo sem matriz.
    kind: Literal["mandatory", "optional", "free"] | None = None


class ParticipantClassroom(Classroom, ClassroomOffer):
    """A turma com a menção do usuário, `None` enquanto não lançada ou sincronizada."""

    id: UUID = Field(description="ID da turma no Followw.")
    subject: ParticipantSubject
    grade: Grade | None = scoped(
        Scope.GRADES, "Menção do usuário, `null` enquanto não lançada.", default=None
    )
    status: ClassroomStatus | None = None
    # `None` enquanto o plano não foi lido no SIGAA.
    has_teaching_plan: bool | None = None


class ClassroomService:
    def __init__(self, sync: SyncDep) -> None:
        self._sync = sync

    async def list_classrooms(
        self, semester: str | None = None
    ) -> list[ParticipantClassroom]:
        """A menção sai do cache: quem a revalida é o sync do login."""
        links = await self.list_links(semester)
        curriculum = await self.curriculum()
        return [to_classroom(link, curriculum) for link in links]

    async def curriculum(self) -> dict[str, Component] | None:
        """A matriz gravada do aluno, que classifica as matérias das turmas."""
        return await self._sync.db.read(
            lambda session: RecommendationRepository(session).curriculum(
                self._sync.registration
            )
        )

    async def list_links(self, semester: str | None = None) -> list[OwnLink]:
        """Os vínculos da lista de turmas, na ordem em que ela é exibida."""
        history_allowed = self._sync.access.allows(Scope.HISTORY)
        if semester == "all" and not history_allowed:
            raise insufficient_scope()
        links = await self.sync_links()
        if semester is not None and not history_allowed:
            current_semesters = {
                link.row.classroom.semester for link in links if link.row.current
            }
            if semester not in current_semesters:
                raise insufficient_scope()
        selected = [link for link in links if _in_semester(link, semester)]
        if not history_allowed and any(not link.row.current for link in selected):
            raise insufficient_scope()
        selected.sort(
            key=lambda link: (
                link.row.classroom.subject.name,
                link.row.classroom.number,
            )
        )
        return sorted(
            selected, key=lambda link: link.row.classroom.semester, reverse=True
        )

    async def sync_links(self) -> list[OwnLink]:
        """Todos os vínculos, sem checar escopo: quem chama decide o que expõe."""

        async def load(session: AsyncSession) -> Cached[list[OwnLink]] | None:
            user = await _user(self._sync.registration, session)
            if user is None or user.classrooms_synced_at is None:
                return None
            return Cached(
                await ClassroomRepository(session).list_by_user_id(user.id),
                user.classrooms_synced_at,
                classrooms_freshness(user.classrooms_synced_at),
            )

        return await self._sync.resolve(sync_classrooms, None, load)

    async def shared_classrooms(self, links: Sequence[OwnLink]) -> dict[str, int]:
        """Turmas em comum com cada colega, pelo cache: não busca membros no SIGAA."""
        ids = [link.row.classroom_id for link in links]
        return await self._sync.db.read(
            lambda session: ClassroomRepository(session).shared_classrooms(ids)
        )

    async def list_members(self, classroom_id: str) -> ClassroomMembers:
        link = await self.get_link(classroom_id)

        async def load(session: AsyncSession) -> Cached[ClassroomMembers] | None:
            repository = ClassroomRepository(session)
            classroom = await repository.get(link.row.classroom_id)
            if classroom is None or classroom.members_synced_at is None:
                return None
            links = await repository.list_members(link.row.classroom_id)
            return Cached(
                ClassroomMembers(
                    students=_members(links, ClassroomRole.ALUNO),
                    monitors=_members(links, ClassroomRole.MONITOR),
                    professors=list(professor_refs(classroom.professors)),
                ),
                classroom.members_synced_at,
                members_freshness(link, classroom.members_synced_at),
            )

        return await self._sync.resolve(sync_members, link, load)

    async def students(self, links: Sequence[OwnLink]) -> list[list[Student]]:
        """Os alunos de cada turma, com o cache e o sync de `list_members`."""

        async def load(
            session: AsyncSession, targets: Sequence[OwnLink]
        ) -> list[Cached[list[Student]] | None]:
            saved = await ClassroomRepository(session).students_by_classroom(
                [link.row.classroom_id for link in targets]
            )
            cached: list[Cached[list[Student]] | None] = []
            for link in targets:
                found = saved.get(link.row.classroom_id)
                if found is None:
                    cached.append(None)
                    continue
                synced_at, rows = found
                cached.append(
                    Cached(
                        [Student(*row) for row in rows],
                        synced_at,
                        members_freshness(link, synced_at),
                    )
                )
            return cached

        return await self._sync.resolve_many(sync_members, links, load)

    async def get_statistics(self, classroom_id: str) -> list[StatisticsShare]:
        link = await self.get_link(classroom_id)
        if link.row.current:
            return []

        async def load(session: AsyncSession) -> Cached[list[StatisticsShare]] | None:
            classroom = await ClassroomRepository(session).get_statistics(
                link.row.classroom_id
            )
            if classroom is None or classroom.statistics_synced_at is None:
                return None
            shares = [
                StatisticsShare.model_validate(item)
                for item in classroom.statistics or []
            ]
            return Cached(
                shares,
                classroom.statistics_synced_at,
                statistics_freshness(
                    classroom.semester, classroom.statistics_synced_at, shares
                ),
            )

        return await self._sync.resolve(sync_statistics, link, load)

    async def get_teaching_plan(
        self, classroom_id: str
    ) -> ClassroomTeachingPlan | None:
        link = await self.get_link(classroom_id)

        async def load(
            session: AsyncSession,
        ) -> Cached[ClassroomTeachingPlan | None] | None:
            classroom = await ClassroomRepository(session).get_teaching_plan(
                link.row.classroom_id
            )
            if classroom is None or classroom.teaching_plan_synced_at is None:
                return None
            plan = classroom.teaching_plan
            return Cached(
                ClassroomTeachingPlan.model_validate(plan)
                if plan is not None
                else None,
                classroom.teaching_plan_synced_at,
                teaching_plan_freshness(classroom.teaching_plan_synced_at),
            )

        return await self._sync.resolve(sync_teaching_plan, link, load)

    @asynccontextmanager
    async def open_material(
        self, classroom_id: str, material_id: str
    ) -> AsyncIterator[MaterialFile]:
        """Abre o arquivo direto do SIGAA: o conteúdo nunca passa pelo cache."""
        link = await self.get_link(classroom_id)
        client = await self._sync.client()
        async with client.classrooms.download_classroom_material(
            link.front_end_id, material_id
        ) as file:
            yield file

    async def get_link(self, classroom_id: str) -> OwnLink:
        """O vínculo pelo `Classroom.id` ou pelo `sigaa_id` da turma."""
        find = partial(find_link, self._sync.registration, classroom_id)
        link, synced_at = await self._sync.db.read(find)
        if link is None:
            # Turma nova ainda fora do cache: relê a lista antes de recusar.
            await self._sync.perform(sync_classrooms, None)
            link, _ = await self._sync.db.read(find)
        elif classrooms_freshness(synced_at) is Freshness.STALE:
            # A lista é o que dá acesso à turma: vencida, revalida como a listagem.
            self._sync.schedule(sync_classrooms, None)
        if link is None:
            raise ClassroomNotFound(f"Turma `{classroom_id}` não é do usuário.")

        if not link.row.current:
            self._sync.access.require(Scope.HISTORY)
        return link


async def find_link(
    registration: str, classroom_id: str, session: AsyncSession
) -> tuple[OwnLink | None, datetime | None]:
    """O vínculo com a turma e quando a lista de turmas foi sincronizada."""
    user = await _user(registration, session)
    if user is None:
        return None, None

    repository = ClassroomRepository(session)
    link = await repository.get_by_id(
        user.id, classroom_id
    ) or await repository.get_by_sigaa_id(user.id, classroom_id)
    return link, user.classrooms_synced_at


async def _user(registration: str, session: AsyncSession) -> User | None:
    return await UserRepository(session).get_by_registration(registration)


def _in_semester(link: OwnLink, semester: str | None) -> bool:
    if semester is None:
        return link.row.current

    return semester == "all" or link.row.classroom.semester == semester


def to_classroom(
    link: OwnLink, curriculum: dict[str, Component] | None = None
) -> ParticipantClassroom:
    classroom = link.row.classroom
    subject = classroom.subject

    return ParticipantClassroom(
        id=classroom.id,
        sigaa_id=classroom.sigaa_id,
        number=classroom.number,
        semester=classroom.semester,
        schedule=classroom.schedule,
        room=classroom.room,
        current=link.row.current,
        subject=ParticipantSubject(
            code=subject.code,
            name=subject.name,
            hours=subject.hours,
            unit=unit_ref(subject.unit),
            kind=subject_kind(curriculum, subject.code)
            if curriculum is not None
            else None,
        ),
        grade=link.row.grade,
        status=link.row.status,
        professors=professor_refs(classroom.professors),
        vacancies=classroom.vacancies,
        occupied=classroom.occupied,
        has_teaching_plan=classroom.has_teaching_plan
        if classroom.teaching_plan_synced_at is not None
        else None,
    )


def _members(
    links: list[ClassroomParticipant], role: ClassroomRole
) -> list[ClassroomMember]:
    users = [link.user for link in links if link.role == role]
    return [_to_member(user) for user in sorted(users, key=lambda u: u.name)]


def _to_member(user: User) -> ClassroomMember:
    assert user.registration is not None, "participante sem matrícula"
    return ClassroomMember(
        name=user.name,
        registration=user.registration,
        photo=user.photo,
        email=user.email,
        course=course_ref(user.course),
        unit=unit_ref(user.course.unit) if user.course else None,
    )


ClassroomServiceDep = Annotated[ClassroomService, Depends()]
