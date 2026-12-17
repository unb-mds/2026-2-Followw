from typing import Annotated

from fastapi import Depends
from pydantic import BaseModel

from api import academic_calendar
from api.db.enums import ClassroomStatus
from api.modules.classrooms.frequency import FrequencyServiceDep
from api.modules.classrooms.posts import ClassroomPostsServiceDep
from api.modules.classrooms.service import ClassroomServiceDep, to_classroom
from api.modules.me.profile import ProfileServiceDep, UserProfile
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


class WrappedService:
    def __init__(
        self,
        profile: ProfileServiceDep,
        classrooms: ClassroomServiceDep,
        frequency: FrequencyServiceDep,
        posts: ClassroomPostsServiceDep,
        sync: SyncDep,
    ) -> None:
        self._profile = profile
        self._classrooms = classrooms
        self._frequency = frequency
        self._posts = posts
        self._sync = sync

    async def get_progress(self, year: int) -> WrappedProgress:
        """Turmas do ano já no cache; agenda o que falta das outras."""
        if self._sync.access.delegated:
            raise insufficient_scope()
        links = await self._classrooms.sync_links()
        total = sum(counts_in_year(link, year) for link in links)
        pending = pending_links(links, year)
        for link in pending:
            self._sync.schedule(sync_wrapped, link)
        return WrappedProgress(synced=total - len(pending), total=total)

    async def get_wrapped(self, year: int) -> Wrapped:
        """Lê cada turma do ano pelos services dela, com o mesmo cache das telas."""
        profile = await self._profile.get_profile()
        assert isinstance(profile, UserProfile), "o Wrapped não é delegável"
        every_link = await self._classrooms.sync_links()
        links = [link for link in every_link if counts_in_year(link, year)]
        views = await self._frequency.views(links)
        curriculum = await self._classrooms.curriculum()
        classrooms: list[YearClassroom] = []
        # Em sequência: as turmas dividem a sessão do SIGAA.
        for link, view in zip(links, views, strict=True):
            classroom = to_classroom(link, curriculum)
            classroom_id = str(classroom.id)
            members = await self._classrooms.list_members(classroom_id)
            posts = await self._posts.list_posts(classroom_id)
            classrooms.append(
                YearClassroom(
                    id=classroom.id,
                    semester=classroom.semester,
                    subject=classroom.subject,
                    professors=classroom.professors,
                    grade=classroom.grade,
                    kind=classroom.subject.kind,
                    current=classroom.current
                    or classroom.status is ClassroomStatus.CURSANDO,
                    schedule=classroom.schedule,
                    lessons=view.lessons,
                    students=members.students,
                    posts=posts,
                )
            )
        # depois do laço: os membros das turmas do ano já estão no cache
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


WrappedServiceDep = Annotated[WrappedService, Depends()]
