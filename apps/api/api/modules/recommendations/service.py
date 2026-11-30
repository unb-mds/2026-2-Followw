from typing import Annotated, NamedTuple
from uuid import UUID

from fastapi import Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness
from api.db.enums import UserLevel
from api.db.models import User
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.me.profile import profile_freshness, sync_profile
from api.modules.me.repository import UserRepository
from api.modules.me.subjects import completed_subjects
from api.modules.me.subjects_repository import SubjectsRepository
from api.modules.public_subjects.repository import (
    SubjectCatalogRepository,
    SubjectCriteria,
)
from api.modules.public_subjects.service import (
    CatalogSubject,
    SubjectRecommendation,
    catalog_subjects,
)
from api.modules.recommendations.ranking import (
    Component,
    Recommendation,
    rank,
)
from api.modules.recommendations.repository import (
    RecommendationRepository,
    in_progress,
)
from api.schemas import normalize
from api.sync import Cached, SyncDep


class Ranking(NamedTuple):
    semester: str | None
    items: list[Recommendation]
    curriculum: dict[str, Component]


class Student(NamedTuple):
    user_id: UUID
    unit_id: int | None
    curriculum: dict[str, Component]


class RecommendationService:
    def __init__(self, sync: SyncDep) -> None:
        self._sync = sync

    async def recommend(self, *, available: bool = False) -> list[CatalogSubject]:
        ranking = await self._ranking()
        return await self._sync.db.read(
            lambda session: _recommended(session, ranking, available)
        )

    async def _ranking(self) -> Ranking:
        """As matérias da oferta mais recente, ordenadas para o próximo semestre do aluno."""
        registration = self._sync.registration

        async def profile(
            session: AsyncSession,
        ) -> Cached[tuple[UserLevel | None, Student | None]] | None:
            user = await UserRepository(session).get_by_registration(registration)
            if user is None or user.profile_synced_at is None:
                return None
            state = profile_freshness(user.profile_synced_at)
            student = await _student(session, user)
            # Sem matriz, só o perfil em dia confirma a ausência.
            if (
                student is None
                and user.level == UserLevel.GRADUACAO
                and state is Freshness.STALE
            ):
                return None
            return Cached((user.level, student), user.profile_synced_at, state)

        level, student = await self._sync.resolve(sync_profile, None, profile)
        if level != UserLevel.GRADUACAO:
            raise HTTPException(
                422, "Recomendações disponíveis somente para graduação."
            )
        if student is None:
            raise HTTPException(422, "Matriz curricular do aluno não identificada.")
        await completed_subjects(self._sync, student.user_id)
        reference, items = await self._sync.db.read(
            lambda session: _rank(session, student)
        )
        return Ranking(reference, items, student.curriculum)


RecommendationServiceDep = Annotated[RecommendationService, Depends()]


async def _student(session: AsyncSession, user: User) -> Student | None:
    """O aluno com a matriz gravada; `None` sem ela."""
    if user.curriculum_id is None:
        return None
    return Student(
        user.id,
        user.course.unit_id if user.course else None,
        await RecommendationRepository(session).components(user.curriculum_id),
    )


async def _rank(
    session: AsyncSession, student: Student
) -> tuple[str | None, list[Recommendation]]:
    classrooms = ClassroomRepository(session)
    reference = await classrooms.offer_semester()
    links = await classrooms.list_student_links(student.user_id, reference)
    user = await session.get(User, student.user_id)
    if links and (user is None or user.grades_synced_at is None):
        raise HTTPException(
            503, "Histórico atualizado durante a consulta; tente novamente."
        )
    curriculum = student.curriculum
    if not curriculum:
        return reference, []
    completed = set(await SubjectsRepository(session).completed(student.user_id, links))
    enrolled = {
        normalize(link.row.classroom.subject_code)
        for link in links
        if in_progress(link)
    }
    # Fora da matriz é módulo livre: só os componentes dela importam.
    offered = curriculum.keys() & {
        normalize(code) for code in await classrooms.offered_subject_codes(reference)
    }
    subjects = RecommendationRepository(session)
    catalog = await subjects.catalog(set(curriculum))
    requirements = {
        normalize(code)
        for subject in catalog.values()
        for rules in (subject.prerequisites, subject.corequisites)
        for group in rules or []
        for code in group
    }
    catalog.update(await subjects.catalog(requirements - catalog.keys()))
    return reference, rank(
        catalog=catalog,
        offered=offered & catalog.keys(),
        curriculum=curriculum,
        completed=completed,
        enrolled=enrolled - completed,
        unit_id=student.unit_id,
    )


async def _recommended(
    session: AsyncSession, ranking: Ranking, available: bool
) -> list[CatalogSubject]:
    """As recomendadas; o ranking já cuida dos requisitos, `available` só tira as cheias."""
    if not ranking.items:
        return []
    repository = SubjectCatalogRepository(session)
    order = {item.code: index for index, item in enumerate(ranking.items)}
    semester = ranking.semester or await repository.latest_semester()
    subjects = await repository.list_subjects(
        SubjectCriteria(
            semester=semester,
            codes=set(order),
            offered=True,
            available=available,
        )
    )
    subjects.sort(key=lambda subject: order[normalize(subject.code)])
    return [
        subject.model_copy(
            update={
                "recommendation": SubjectRecommendation.model_validate(
                    ranking.items[order[normalize(subject.code)]], from_attributes=True
                )
            }
        )
        for subject in await catalog_subjects(
            session, ranking.curriculum, subjects, semester
        )
    ]
