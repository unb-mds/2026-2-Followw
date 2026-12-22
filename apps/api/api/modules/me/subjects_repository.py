import enum
from collections import defaultdict
from dataclasses import dataclass, field, replace
from typing import NamedTuple
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.academic_calendar import grades_closed, parse_semester
from api.db.enums import ClassroomRole, ClassroomStatus, CompletedSubjectStatus
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    CurriculumComponent,
    OwnLink,
    Subject,
    TranscriptApproval,
    UserCompletedSubject,
)
from api.equivalences import load_curriculum_equivalences, merge_equivalences
from api.modules.recommendations.ranking import Component, components_by_code
from api.schemas import normalize


class SubjectStatus(str, enum.Enum):
    # Aprovação por menção ou registrada como APR no histórico.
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


@dataclass(frozen=True)
class ProjectionCurriculum:
    components: dict[str, Component]
    rules: dict[str, Equivalence]
    splits: dict[str, list[str]] = field(default_factory=dict)
    dispensed: frozenset[str] = frozenset()
    hours: dict[str, int] = field(default_factory=dict)


async def mandatory_splits(
    session: AsyncSession,
    curriculum_id: UUID,
    required: set[str],
    rules: dict[str, Equivalence],
) -> dict[str, list[str]]:
    """Uma origem substitui várias obrigatórias só com grupo inverso e carga coincidentes."""
    targets = defaultdict(set)
    for code in required.intersection(rules):
        for group in rules[code].groups:
            if len(group) == 1 and group.isdisjoint(required):
                targets[next(iter(group))].add(code)
    candidates = {source: codes for source, codes in targets.items() if len(codes) > 1}
    if not candidates:
        return {}
    rows = await session.execute(
        select(Subject.code, Subject.hours, Subject.equivalences).where(
            Subject.code.in_(candidates)
        )
    )
    specific = await load_curriculum_equivalences(
        session, curriculum_id, candidates.keys()
    )
    return {
        source: sorted(candidates[source])
        for source, hours, groups in rows
        if hours == sum(rules[c].hours for c in candidates[source])
        and any(
            set(group) == candidates[source]
            for group in merge_equivalences(groups, specific.get(source)) or []
        )
    }


def projection_history(
    subjects: CompletedSubjects, curriculum: ProjectionCurriculum
) -> tuple[ProjectionCurriculum, dict[str, int | None]]:
    # Uma dispensa satisfaz o destino sem virar origem de outra equivalência.
    dispensed = frozenset(
        code
        for code, item in subjects.items()
        if item.status == SubjectStatus.DISPENSED
    )
    hours = {
        code: item.hours
        for code, item in subjects.items()
        if code not in dispensed or code in curriculum.components
    }
    return replace(curriculum, dispensed=dispensed), hours


def pending_grade(status: ClassroomStatus | None, semester: str) -> bool:
    return status in (None, ClassroomStatus.CURSANDO) or (
        status == ClassroomStatus.CONCLUIDO and not grades_closed(semester)
    )


type Approvals = dict[tuple[str, str | None], int | None]


def approved_classes(links: list[OwnLink]) -> Approvals:
    return {
        (
            normalize(link.row.classroom.subject_code),
            link.row.classroom.semester,
        ): link.row.classroom.subject.hours
        for link in links
        if link.row.grade and link.row.grade.approved
    }


def approval_totals(
    approvals: Approvals, before: str | None = None
) -> dict[str, int | None]:
    totals = {}
    for (code, semester), hours in approvals.items():
        if before and semester and semester >= before:
            continue
        previous = totals.get(code, 0)
        totals[code] = None if previous is None or hours is None else previous + hours
    return totals


class SubjectsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def approvals(self, user_id: UUID, grades: Approvals) -> Approvals:
        """O PDF prevalece na mesma oferta e preserva atividades repetidas."""
        row = TranscriptApproval
        rows = await self._session.execute(
            select(
                row.subject_code, row.semester, func.coalesce(row.hours, Subject.hours)
            )
            .outerjoin(Subject, Subject.code == row.subject_code)
            .where(row.user_id == user_id)
        )
        transcript = {}
        for code, semester, hours in rows:
            key = (code, semester)
            previous = transcript.get(key, 0)
            transcript[key] = (
                None if previous is None or hours is None else previous + hours
            )
        # Sem semestre no PDF, não há evidência de que a turma seja outra ocorrência.
        return {
            key: hours
            for key, hours in grades.items()
            if (key[0], None) not in transcript
        } | transcript

    async def completed(self, user_id: UUID, links: list[OwnLink]) -> CompletedSubjects:
        approved = await self.approvals(user_id, approved_classes(links))
        return await self.with_exemptions(user_id, approval_totals(approved))

    async def with_exemptions(
        self, user_id: UUID, approved: dict[str, int | None]
    ) -> CompletedSubjects:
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
            code: CompletedSubject(status=SubjectStatus.APPROVED, hours=hours)
            for code, hours in approved.items()
        }
        return dict(sorted(subjects.items()))

    async def workload(
        self, user_id: UUID, curriculum: ProjectionCurriculum
    ) -> tuple[dict[str, int], CompletedSubjects]:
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
                    completed[code, semester] = hours
            elif active and pending_grade(status, semester) and hours and hours > 0:
                current[code] = hours
        if not current:
            return current, {}
        approved = await self.approvals(user_id, completed)
        return current, await self.with_exemptions(user_id, approval_totals(approved))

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
        hours = {}
        for row in rows:
            if row.hours is not None:
                hours[normalize(row.subject_code)] = row.hours
            components.append(Component.model_validate(row))
            code = normalize(row.subject_code)
            equivalences = merge_equivalences(row.equivalences, specific.get(code))
            if equivalences and row.hours and row.hours > 0:
                rules[code] = Equivalence(
                    row.hours,
                    [{normalize(c) for c in group} for group in equivalences if group],
                )
        indexed = components_by_code(components)
        required = {code for code, item in indexed.items() if item.kind == "required"}
        splits = await mandatory_splits(self._session, curriculum_id, required, rules)
        return ProjectionCurriculum(indexed, rules, splits, hours=hours)
