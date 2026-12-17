from functools import partial
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.db.models import User
from api.modules.classrooms.frequency import FrequencyServiceDep
from api.modules.classrooms.lessons import ClassroomFrequencyView
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    ClassroomServiceDep,
    ParticipantClassroom,
    Student,
    sync_grades,
    to_classroom,
)
from api.modules.me.profile import ProfileServiceDep, UserProfile
from api.modules.me.subjects import resolve_grades
from api.modules.oauth.scopes import insufficient_scope
from api.modules.wrapped.summary import Wrapped, YearClassroom, build_wrapped
from api.modules.wrapped.warmup import (
    SKIPPED_STATUSES,
    counts_in_year,
    pending_links,
    sync_wrapped,
)
from api.sync import SyncDep


class WrappedProgress(BaseModel):
    synced: int
    total: int
    grades_synced: bool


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
        links = await self._classrooms.sync_links()
        total = sum(counts_in_year(link, year) for link in links)
        pending = pending_links(links, year)
        for link in pending:
            self._sync.schedule(sync_wrapped, link)
        grades_pending = bool(links) and await self._sync.db.read(
            partial(_needs_grades, links[0].row.user_id)
        )
        if grades_pending:
            self._sync.schedule(sync_grades, None)
        return WrappedProgress(
            synced=total - len(pending),
            total=total,
            grades_synced=not grades_pending,
        )

    async def get_wrapped(self, year: int) -> Wrapped:
        """Lê cada turma do ano pelos services dela, com o mesmo cache das telas."""
        profile = await self._profile.get_profile()
        assert isinstance(profile, UserProfile), "o Wrapped não é delegável"
        every_link = await self._classrooms.sync_links()
        if every_link:
            # as menções decidem a integralização: relê os vínculos se vierem agora
            await resolve_grades(self._sync, every_link[0].row.user_id)
            every_link = await self._classrooms.sync_links()
        links = [link for link in every_link if counts_in_year(link, year)]
        views = await self._frequency.views(links)
        curriculum = await self._classrooms.curriculum()
        students = await self._classrooms.students(links)
        classrooms = [
            _year_classroom(to_classroom(link, curriculum), view, members)
            for link, view, members in zip(links, views, students, strict=True)
        ]
        # depois dos alunos: os membros das turmas do ano já estão no cache
        shared = await self._classrooms.shared_classrooms(
            [link for link in every_link if link.row.status not in SKIPPED_STATUSES]
        )
        return build_wrapped(
            year,
            academic_calendar.today(),
            profile.registration,
            classrooms,
            entry_semester=profile.entry_semester,
            workload=profile.workload,
            integralization=profile.integralization,
            shared_classrooms=shared,
        )


async def _needs_grades(user_id: UUID, session: AsyncSession) -> bool:
    user = await session.get(User, user_id)
    if user is None or user.grades_synced_at is not None:
        return False
    classrooms = ClassroomRepository(session)
    return bool(
        await classrooms.list_student_links(user_id, await classrooms.offer_semester())
    )


def _year_classroom(
    classroom: ParticipantClassroom,
    view: ClassroomFrequencyView,
    students: list[Student],
) -> YearClassroom:
    return YearClassroom(
        id=classroom.id,
        semester=classroom.semester,
        subject=classroom.subject,
        professors=classroom.professors,
        grade=classroom.grade,
        kind=classroom.subject.kind,
        # só a lista ativa do SIGAA: turma consolidada segue "cursando" na situação
        current=bool(classroom.current),
        schedule=classroom.schedule,
        lessons=view.lessons,
        students=students,
    )


WrappedServiceDep = Annotated[WrappedService, Depends()]
