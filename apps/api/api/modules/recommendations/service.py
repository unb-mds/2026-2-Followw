from typing import NamedTuple
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.enums import UserLevel
from api.db.models import User
from api.logger import log_result
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.me.profile import resolve_profile
from api.modules.me.subjects import resolve_grades
from api.modules.me.subjects_repository import SubjectsRepository
from api.modules.me.transcript_sync import resolve_transcript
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
from api.sync import Sync


class Ranking(NamedTuple):
    semester: str | None
    items: list[Recommendation]
    curriculum_id: UUID
    curriculum: dict[str, Component]


class Student(NamedTuple):
    user_id: UUID
    unit_id: int | None
    curriculum_id: UUID
    curriculum: dict[str, Component]


def _unavailable(user: User | None) -> HTTPException:
    if user and user.level != UserLevel.GRADUACAO:
        log_result(reason="not_undergraduate")
        return HTTPException(422, "Recomendações disponíveis somente para graduação.")
    log_result(
        reason="curriculum_not_found" if user else "profile_not_found",
        course_id=user.course_id if user else None,
        transcript_synced=bool(user and user.transcript_synced_at),
    )
    return HTTPException(422, "Matriz curricular do aluno não identificada.")


class RecommendationService:
    def __init__(self, sync: Sync) -> None:
        self._sync = sync

    async def ranking(self, semester: str | None = None) -> Ranking:
        """As matérias da oferta de `semester` (ou da mais recente), ordenadas para o aluno."""
        user = await resolve_profile(self._sync)
        if user.level != UserLevel.GRADUACAO:
            raise _unavailable(user)
        user = await resolve_transcript(self._sync, user)
        if user.curriculum_id is None:
            raise _unavailable(user)
        await resolve_grades(self._sync, user.id)
        return await self._sync.db.read(
            lambda session: _ranking(session, user.id, semester)
        )


async def _ranking(
    session: AsyncSession, user_id: UUID, semester: str | None
) -> Ranking:
    # O histórico e a troca de vínculo bloqueiam esta linha antes de gravar.
    user = await session.scalar(
        select(User).where(User.id == user_id).with_for_update(read=True, of=User)
    )
    student = (
        await _student(session, user)
        if user and user.level == UserLevel.GRADUACAO
        else None
    )
    if student is None:
        raise _unavailable(user)
    reference, items = await _rank(session, student, semester)
    return Ranking(reference, items, student.curriculum_id, student.curriculum)


async def _student(session: AsyncSession, user: User) -> Student | None:
    if user.curriculum_id is None:
        return None
    return Student(
        user.id,
        user.course.unit_id if user.course else None,
        user.curriculum_id,
        await RecommendationRepository(session).components(user.curriculum_id),
    )


async def _rank(
    session: AsyncSession, student: Student, semester: str | None = None
) -> tuple[str | None, list[Recommendation]]:
    classrooms = ClassroomRepository(session)
    reference = semester or await classrooms.offer_semester()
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
    # Fora da matriz é componente eletivo: só os componentes dela importam.
    offered = curriculum.keys() & {
        normalize(code) for code in await classrooms.offered_subject_codes(reference)
    }
    subjects = RecommendationRepository(session)
    catalog = await subjects.catalog(set(curriculum), student.curriculum_id)
    requirements = {
        normalize(code)
        for subject in catalog.values()
        for rules in (subject.prerequisites, subject.corequisites)
        for group in rules or []
        for code in group
    }
    catalog.update(
        await subjects.catalog(requirements - catalog.keys(), student.curriculum_id)
    )
    return reference, rank(
        catalog=catalog,
        offered=offered & catalog.keys(),
        curriculum=curriculum,
        completed=completed,
        enrolled=enrolled - completed,
        unit_id=student.unit_id,
    )
