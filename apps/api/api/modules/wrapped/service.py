from collections import Counter, defaultdict
from functools import partial
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.db.models import ClassroomProfessor, OwnLink, Professor, User
from api.logger import log_result
from api.modules.badges.repository import BadgeRepository
from api.modules.badges.service import OwnedBadge, badge_view, owned_badge
from api.modules.classrooms.frequency import FrequencyServiceDep, sync_frequency
from api.modules.classrooms.lessons import ClassroomFrequencyView
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    ClassroomServiceDep,
    ParticipantClassroom,
    Student,
    sync_grades,
    sync_members,
    to_classroom,
)
from api.modules.me.profile import ProfileServiceDep, profile_workload, resolve_profile
from api.modules.me.repository import UserRepository
from api.modules.me.subjects import resolve_grades
from api.modules.me.subjects_repository import (
    SubjectsRepository,
    approval_totals,
    approved_classes,
    pending_grade,
    projection_history,
)
from api.modules.me.transcript_sync import stale_transcript, sync_transcript
from api.modules.oauth.scopes import insufficient_scope
from api.modules.wrapped.comparisons import compute_comparisons, load_benchmarks
from api.modules.wrapped.missing_members import unavailable_members
from api.modules.wrapped.summary import Course, Wrapped, YearClassroom, build_wrapped
from api.modules.wrapped.warmup import (
    SKIPPED_STATUSES,
    counts_in_year,
    pending_links,
    sync_wrapped,
)
from api.schemas import ProfessorRef
from api.sync import SyncDep


class WrappedProgress(BaseModel):
    synced: int
    total: int
    grades_synced: bool


def _faculty_limit(missing: int, total: int) -> bool:
    return total > 0 and 4 * missing >= total


class WrappedService:
    def __init__(
        self,
        profile: ProfileServiceDep,
        classrooms: ClassroomServiceDep,
        frequency: FrequencyServiceDep,
        sync: SyncDep,
    ) -> None:
        self._profile = profile
        self._classrooms = classrooms
        self._frequency = frequency
        self._sync = sync

    async def get_progress(self, year: int) -> WrappedProgress:
        """Turmas do ano já no cache; agenda o que falta das outras e das menções."""
        if self._sync.access.delegated:
            raise insufficient_scope()
        user = await resolve_profile(self._sync)
        links = await self._classrooms.sync_links()
        annual = [link for link in links if counts_in_year(link, year)]
        total = len(annual)
        absent = [
            link
            for link in annual
            if link.row.classroom.members_synced_at is not None
            and not link.row.classroom.professors
        ]
        unavailable = await unavailable_members(annual)
        pending = pending_links(links, year)
        missing = Counter()
        pending_ids = set()
        blocked = _faculty_limit(len(absent) + len(unavailable), total)
        if blocked:
            pending_ids.update(link.row.classroom_id for link in absent)
            missing[sync_members] += len(absent)
            for link in absent:
                self._sync.schedule(sync_members, link)
        for link, tasks in pending:
            if link.row.classroom_id in unavailable:
                if not blocked:
                    tasks.remove(sync_members)
                if not tasks:
                    continue
                if sync_frequency in tasks:
                    self._sync.schedule(sync_frequency, link)
            else:
                self._sync.schedule(sync_wrapped, link)
            missing.update(tasks)
            pending_ids.add(link.row.classroom_id)
        grades_pending = bool(links) and await self._sync.db.read(
            partial(_needs_grades, user.id)
        )
        if grades_pending:
            self._sync.schedule(sync_grades, None)
        if (pending_ids or grades_pending) and stale_transcript(user):
            self._sync.schedule(sync_transcript, None)
        progress = WrappedProgress(
            synced=total - len(pending_ids),
            total=total,
            grades_synced=not grades_pending,
        )

        log_result(
            wrapped_total=progress.total,
            wrapped_missing_faculty=len(absent),
            wrapped_unavailable_members=len(unavailable),
            wrapped_synced=progress.synced,
            wrapped_grades_synced=progress.grades_synced,
            wrapped_pending_frequency=missing[sync_frequency],
            wrapped_pending_members=missing[sync_members],
        )
        return progress

    async def get_wrapped(self, year: int, *, fetch_members: bool = True) -> Wrapped:
        """Lê cada turma do ano pelos services dela, com o mesmo cache das telas."""
        if self._sync.access.delegated:
            raise insufficient_scope()
        user = await self._profile.resolve_user()
        assert user.registration
        every_link = await resolve_grades(self._sync, user.id)
        if self._sync.pending_conflicts:
            raise HTTPException(504, "Menções ainda incompletas para a retrospectiva.")
        links = [link for link in every_link if counts_in_year(link, year)]
        views = await self._frequency.views(links)
        course = await self._sync.db.read(partial(_course, user, every_link, year))
        if fetch_members:
            unavailable = await unavailable_members(links)
        else:
            unavailable = {
                link.row.classroom_id
                for link in links
                if link.row.classroom.members_synced_at is None
            }
        available = [link for link in links if link.row.classroom_id not in unavailable]
        rows = await self._classrooms.students(available)
        students = {
            link.row.classroom_id: group
            for link, group in zip(available, rows, strict=True)
        }
        # A leitura dos alunos pode ter atualizado os docentes depois da carga dos vínculos.
        professors = (
            await self._sync.db.read(partial(_professors, links)) if links else {}
        )
        absent = len(links) - len(professors.keys() - unavailable)
        if _faculty_limit(absent, len(links)):
            log_result(
                reason="missing_faculty_limit",
                task="sync_members",
                wrapped_total=len(links),
                wrapped_missing_faculty=absent,
                wrapped_unavailable_members=len(unavailable),
            )
            raise HTTPException(
                504, "Listas de docentes incompletas para a retrospectiva."
            )
        classrooms = [
            _year_classroom(
                to_classroom(link),
                view,
                students.get(link.row.classroom_id, []),
                professors.get(link.row.classroom_id, []),
            )
            for link, view in zip(links, views, strict=True)
        ]
        # depois dos alunos: os membros das turmas do ano já estão no cache
        shared = await self._classrooms.shared_classrooms(
            [link for link in every_link if link.row.status not in SKIPPED_STATUSES]
        )
        wrapped = build_wrapped(
            year,
            academic_calendar.today(),
            user.registration,
            classrooms,
            entry_semester=user.entry_semester,
            course=course,
            integralization=user.integralization,
            shared_classrooms=shared,
        )
        if unavailable:
            wrapped.partial_members = True
            log_result(
                wrapped_unavailable_members=len(unavailable), wrapped_total=len(links)
            )
        wrapped = await self._sync.db.read(
            partial(_with_badges, user.registration, wrapped)
        )
        return await _with_comparisons(
            wrapped,
            course_name=user.course.name if user.course else None,
            entry_semester=user.entry_semester,
        )

    async def claim_badge(self, year: int, key: str) -> OwnedBadge:
        """Resgata um emblema das personas desbloqueadas, uma vez por Wrapped."""
        if self._sync.access.delegated:
            raise insufficient_scope()
        source = wrapped_badge_source(year)
        if await self._sync.db.read(
            partial(_already_claimed, self._sync.registration, source)
        ):
            raise HTTPException(409, "O emblema deste Wrapped já foi resgatado.")
        wrapped = await self.get_wrapped(year, fetch_members=False)
        if wrapped.badge_claimed:
            raise HTTPException(409, "O emblema deste Wrapped já foi resgatado.")
        if key not in {badge.key for badge in wrapped.badges}:
            raise HTTPException(422, "Emblema indisponível para resgate.")
        return await self._sync.db.write(
            partial(_claim, self._sync.registration, key, source)
        )


def wrapped_badge_source(year: int) -> str:
    return f"wrapped-{year}"


async def _with_comparisons(
    wrapped: Wrapped, *, course_name: str | None, entry_semester: str | None
) -> Wrapped:
    benchmarks = await load_benchmarks(wrapped.year)
    if benchmarks is None:
        return wrapped
    comparisons = compute_comparisons(
        wrapped,
        benchmarks,
        course_name=course_name,
        entry_semester=entry_semester,
    )
    return wrapped.model_copy(update={"comparisons": comparisons})


async def _with_badges(
    registration: str, wrapped: Wrapped, session: AsyncSession
) -> Wrapped:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return wrapped
    badges = BadgeRepository(session)
    owned = await badges.owned(user.id)
    owned_keys = {badge.badge_key for badge in owned}
    source = wrapped_badge_source(wrapped.year)
    claimed = next((badge for badge in owned if badge.source == source), None)
    catalog = await badges.catalog(wrapped.unlocked_personas)
    return wrapped.model_copy(
        update={
            "badges": [
                badge_view(badge) for badge in catalog if badge.key not in owned_keys
            ],
            "badge_claimed": claimed is not None,
            "claimed_badge": owned_badge(claimed) if claimed is not None else None,
        }
    )


async def _already_claimed(
    registration: str, source: str, session: AsyncSession
) -> bool:
    user = await UserRepository(session).get_by_registration(registration)
    return user is not None and await BadgeRepository(session).has_source(
        user.id, source
    )


async def _claim(
    registration: str, key: str, source: str, session: AsyncSession
) -> OwnedBadge:
    user = await UserRepository(session).get_by_registration(registration)
    assert user is not None, "o Wrapped só existe para quem já sincronizou"
    badges = BadgeRepository(session)
    # Outra requisição pode ter resgatado entre a leitura e a escrita.
    if await badges.has_source(user.id, source):
        raise HTTPException(409, "O emblema deste Wrapped já foi resgatado.")
    return owned_badge(await badges.claim(user.id, key, source))


async def _needs_grades(user_id: UUID, session: AsyncSession) -> bool:
    user = await session.get(User, user_id)
    if user is None or user.grades_synced_at is not None:
        return False
    classrooms = ClassroomRepository(session)
    return bool(
        await classrooms.list_student_links(user_id, await classrooms.offer_semester())
    )


async def _course(
    user: User, links: list[OwnLink], year: int, session: AsyncSession
) -> Course | None:
    workload = profile_workload(user)
    if not workload or not user.curriculum:
        return None
    subjects = SubjectsRepository(session)
    curriculum = await subjects.curriculum(user.curriculum.id)
    if not curriculum.components:
        return None
    eligible = [
        link
        for link in links
        if link.row.classroom.semester < f"{year}.1" or counts_in_year(link, year)
    ]
    approved = await subjects.approvals(user.id, approved_classes(eligible))
    completed = await subjects.with_exemptions(
        user.id, approval_totals(approved, before=f"{year}.1")
    )
    curriculum, previous = projection_history(completed, curriculum)
    return Course(
        workload=workload,
        curriculum=curriculum,
        previous=previous,
        approvals=approval_totals(approved, before=f"{year}.3"),
        # resolve_grades já garantiu as menções das turmas do aluno.
        elective_limit=user.curriculum.elective_max_workload
        if user.transcript_synced_at
        else None,
    )


async def _professors(
    links: list[OwnLink], session: AsyncSession
) -> dict[UUID, list[ProfessorRef]]:
    by_classroom = defaultdict(list)
    column = ClassroomProfessor.classroom_id
    rows = await session.execute(
        select(column, Professor)
        .join(Professor, Professor.id == ClassroomProfessor.professor_id)
        .where(column.in_([link.row.classroom_id for link in links]))
        .order_by(Professor.name)
    )
    for classroom_id, professor in rows:
        by_classroom[classroom_id].append(ProfessorRef.model_validate(professor))
    return by_classroom


def _year_classroom(
    classroom: ParticipantClassroom,
    view: ClassroomFrequencyView,
    students: list[Student],
    professors: list[ProfessorRef],
) -> YearClassroom:
    return YearClassroom(
        id=classroom.id,
        semester=classroom.semester,
        subject=classroom.subject,
        professors=professors,
        grade=classroom.grade,
        current=bool(classroom.current)
        and pending_grade(classroom.status, classroom.semester),
        schedule=classroom.schedule,
        lessons=view.lessons,
        students=students,
    )


WrappedServiceDep = Annotated[WrappedService, Depends()]
