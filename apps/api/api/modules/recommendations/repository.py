from collections.abc import Collection
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.db.enums import ClassroomStatus
from api.db.models import CurriculumComponent, OwnLink, Subject
from api.equivalences import effective_equivalences, load_curriculum_equivalences
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.me.profile import student_curriculum
from api.modules.me.repository import UserRepository
from api.modules.me.subjects_repository import SubjectsRepository
from api.modules.recommendations.ranking import (
    CatalogSubject,
    Component,
    components_by_code,
)
from api.schemas import normalize


def in_progress(link: OwnLink) -> bool:
    """Cursando, ou encerrada com a menção ainda por consolidar."""
    row = link.row
    return row.status == ClassroomStatus.CURSANDO or (
        row.status == ClassroomStatus.CONCLUIDO
        and row.grade is None
        and not academic_calendar.grades_closed(row.classroom.semester)
    )


class RecommendationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def curriculum(self, registration: str) -> dict[str, Component] | None:
        user = await UserRepository(self._session).get_by_registration(registration)
        matrix = await student_curriculum(self._session, user) if user else None
        return await self.components(matrix.id) if matrix else None

    async def done(self, user_id: UUID, semester: str | None = None) -> set[str]:
        """Como no ranking: concluídas e em andamento até `semester` ou a oferta mais recente."""
        classrooms = ClassroomRepository(self._session)
        links = await classrooms.list_student_links(
            user_id, semester or await classrooms.offer_semester()
        )
        completed = await SubjectsRepository(self._session).completed(user_id, links)
        return completed.keys() | {
            normalize(link.row.classroom.subject_code)
            for link in links
            if in_progress(link)
        }

    async def components(self, curriculum_id: UUID) -> dict[str, Component]:
        return components_by_code(
            [
                Component.model_validate(c)
                for c in await self._session.scalars(
                    select(CurriculumComponent).where(
                        CurriculumComponent.curriculum_id == curriculum_id
                    )
                )
            ]
        )

    async def catalog(
        self, codes: Collection[str], curriculum_id: UUID | None = None
    ) -> dict[str, CatalogSubject]:
        """Os componentes pelos códigos normalizados, como os grava o seed."""
        if not codes:
            return {}
        subjects = list(
            await self._session.scalars(select(Subject).where(Subject.code.in_(codes)))
        )
        specific = await load_curriculum_equivalences(
            self._session, curriculum_id, {subject.code for subject in subjects}
        )
        return {
            normalize(subject.code): CatalogSubject.model_validate(subject).model_copy(
                update={"equivalences": effective_equivalences(subject, specific)}
            )
            for subject in subjects
        }
