import enum
from typing import NamedTuple
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.academic_calendar import parse_semester
from api.db.enums import ClassroomRole, ClassroomStatus, CompletedSubjectStatus
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    CurriculumComponent,
    OwnLink,
    Subject,
    UserCompletedSubject,
)
from api.equivalences import load_curriculum_equivalences, merge_equivalences
from api.modules.recommendations.ranking import Component, components_by_code
from api.schemas import normalize


class SubjectStatus(str, enum.Enum):
    # Aprovada numa turma (SS, MS ou MM).
    APPROVED = "approved"
    # Cumprida (CUMP) no histórico acadêmico.
    FULFILLED = "fulfilled"
    DISPENSED = "dispensed"


class CompletedSubject(BaseModel):
    model_config = ConfigDict(frozen=True)

    status: SubjectStatus
    hours: int | None


type CompletedSubjects = dict[str, CompletedSubject]


class Equivalence(NamedTuple):
    hours: int
    groups: list[set[str]]


class ProjectionCurriculum(NamedTuple):
    components: dict[str, Component]
    rules: dict[str, Equivalence]


class SubjectsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def completed(self, user_id: UUID, links: list[OwnLink]) -> CompletedSubjects:
        """A aprovação na turma prevalece sobre aproveitamentos e dispensas."""
        transcript = await self._session.execute(
            select(
                UserCompletedSubject.subject_code,
                UserCompletedSubject.status,
                Subject.hours,
            )
            .outerjoin(Subject, Subject.code == UserCompletedSubject.subject_code)
            .where(UserCompletedSubject.user_id == user_id)
        )
        subjects = {
            normalize(code): CompletedSubject(
                status=SubjectStatus.DISPENSED
                if status == CompletedSubjectStatus.DISP
                else SubjectStatus.FULFILLED,
                hours=hours,
            )
            for code, status, hours in transcript
        } | {
            normalize(link.row.classroom.subject_code): CompletedSubject(
                status=SubjectStatus.APPROVED, hours=link.row.classroom.subject.hours
            )
            for link in links
            if link.row.grade and link.row.grade.approved
        }
        return dict(sorted(subjects.items()))

    async def workload(
        self, user_id: UUID
    ) -> tuple[dict[str, int], dict[str, int | None]]:
        """Cargas em andamento e concluídas, sem carregar turmas e docentes no perfil."""
        link = ClassroomParticipant
        rows = await self._session.execute(
            select(
                Subject.code,
                Subject.hours,
                Classroom.semester,
                link.grade,
                link.current,
                link.status,
            )
            .select_from(link)
            .join(link.classroom)
            .join(Classroom.subject)
            .where(
                link.user_id == user_id,
                link.front_end_id.is_not(None),
                link.role == ClassroomRole.ALUNO,
                link.current | link.grade.is_not(None),
            )
        )
        current = {}
        completed = {}
        for code, hours, semester, grade, active, status in rows:
            if parse_semester(semester) is None:
                continue
            code = normalize(code)
            if grade is not None:
                if grade.approved:
                    completed[code] = hours
            elif (
                active
                and status in (None, ClassroomStatus.CURSANDO)
                and hours is not None
                and hours > 0
            ):
                current[code] = hours
        if current:
            transcript = await self._session.execute(
                select(Subject.code, Subject.hours)
                .join(
                    UserCompletedSubject,
                    UserCompletedSubject.subject_code == Subject.code,
                )
                .where(
                    UserCompletedSubject.user_id == user_id,
                    UserCompletedSubject.status != CompletedSubjectStatus.DISP,
                )
            )
            for code, hours in transcript:
                completed.setdefault(normalize(code), hours)
        return current, completed

    async def curriculum(self, curriculum_id: UUID) -> ProjectionCurriculum:
        component = CurriculumComponent
        rows = (
            await self._session.execute(
                select(
                    component.subject_code,
                    component.kind,
                    component.period,
                    Subject.hours,
                    Subject.equivalences,
                )
                .outerjoin(Subject, Subject.code == component.subject_code)
                .where(component.curriculum_id == curriculum_id)
            )
        ).all()
        specific = await load_curriculum_equivalences(
            self._session, curriculum_id, {row.subject_code for row in rows}
        )
        components = []
        rules = {}
        for row in rows:
            components.append(Component.model_validate(row))
            code = normalize(row.subject_code)
            equivalences = merge_equivalences(row.equivalences, specific.get(code))
            if equivalences and row.hours and row.hours > 0:
                rules[code] = Equivalence(
                    row.hours,
                    [{normalize(c) for c in group} for group in equivalences if group],
                )
        return ProjectionCurriculum(components_by_code(components), rules)
