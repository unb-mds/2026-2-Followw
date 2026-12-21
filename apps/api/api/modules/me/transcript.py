import re
from collections.abc import Iterator
from datetime import datetime
from uuid import UUID

from sigaa_client import (
    ClassroomGrade,
    Grade,
    SigaaParseError,
    Transcript,
    TranscriptComponent,
    TranscriptStatus,
)
from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.enums import CompletedSubjectStatus
from api.db.models import (
    Curriculum,
    Subject,
    TranscriptApproval,
    User,
    UserCompletedSubject,
)
from api.logger import event, log_result
from api.modules.classrooms.repository import ClassroomRepository, GradeResolution
from api.schemas import normalize

type GradeConflicts = dict[tuple[str, str], frozenset[Grade | None]]

COMPLETED_TRANSCRIPT_STATUSES = frozenset(
    (TranscriptStatus.CUMP, TranscriptStatus.DISP)
)
GRADED_TRANSCRIPT_STATUSES = frozenset(
    (
        TranscriptStatus.APR,
        TranscriptStatus.REP,
        TranscriptStatus.REPF,
        TranscriptStatus.REPMF,
    )
)


def completed_components(transcript: Transcript) -> dict[str, TranscriptComponent]:
    """Filtra aproveitamentos e dispensas do histórico, rejeitando entradas ambíguas."""
    completed: dict[str, TranscriptComponent] = {}
    for item in transcript.components:
        if item.status not in COMPLETED_TRANSCRIPT_STATUSES:
            continue
        code = normalize(item.code)
        previous = completed.setdefault(code, item)
        if (previous.status, previous.grade) != (item.status, item.grade):
            raise SigaaParseError("Componente ambíguo no histórico acadêmico.")
    return completed


def _graded_components(
    transcript: Transcript,
) -> Iterator[tuple[str, str, str | None, Grade]]:
    for item in transcript.components:
        if (
            item.status in GRADED_TRANSCRIPT_STATUSES
            and item.semester
            and item.grade is not None
        ):
            yield normalize(item.code), item.semester, item.classroom_number, item.grade


def transcript_grades(transcript: Transcript) -> list[ClassroomGrade]:
    """Extrai menções consolidadas por `(código, semestre)`, descartando conflitos."""
    grades: dict[tuple[str, str], Grade | None] = {}
    for code, semester, _, grade in _graded_components(transcript):
        key = (code, semester)
        if grades.setdefault(key, grade) != grade:
            grades[key] = None
    return [
        ClassroomGrade(subject_code=code, semester=semester, grade=grade)
        for (code, semester), grade in grades.items()
        if grade is not None
    ]


def grades_by_classroom(
    transcript: Transcript,
    conflicts: GradeConflicts,
) -> GradeResolution:
    """Confirma uma única menção do relatório por código, semestre e turma."""
    resolution = GradeResolution()
    reasons = resolution.reasons
    incomplete = {
        normalize(item.code)
        for item in transcript.components
        if not item.semester
        and item.status in GRADED_TRANSCRIPT_STATUSES
        and item.grade is not None
    }
    for pair in conflicts:
        reasons[pair] = (
            "incomplete_semester" if pair[0] in incomplete else "no_graded_component"
        )
    results: dict[tuple[str, str, str], Grade | None] = {}
    for code, semester, number, grade in _graded_components(transcript):
        pair = (code, semester)
        if pair not in conflicts:
            continue
        if not number:
            reasons[pair] = "missing_classroom"
            continue
        key = (code, semester, number)
        if results.setdefault(key, grade) != grade:
            results[key] = None
    for key, grade in results.items():
        pair = key[:2]
        reasons[pair] = "classroom_mismatch"
        if grade is None:
            resolution.rejected[key] = "contradictory_grades"
        elif grade not in conflicts[pair]:
            resolution.rejected[key] = "grade_not_in_report"
        else:
            resolution.grades[key] = grade
    return resolution


class TranscriptRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def clear(self, user_id: UUID) -> None:
        await self._session.execute(
            delete(TranscriptApproval).where(TranscriptApproval.user_id == user_id)
        )
        await self._session.execute(
            delete(UserCompletedSubject).where(UserCompletedSubject.user_id == user_id)
        )

    async def save(
        self,
        account: User,
        transcript: Transcript,
        synced_at: datetime,
        *,
        sync_grades: bool = False,
        pending_conflicts: tuple[datetime, GradeConflicts] | None = None,
    ) -> None:
        user = await self._session.scalar(
            select(User)
            .where(User.id == account.id)
            .with_for_update(of=User, key_share=True)
        )
        if (
            user is None
            or user.registration != account.registration
            or user.course_id != account.course_id
            or user.level != account.level
            or (user.transcript_synced_at and user.transcript_synced_at >= synced_at)
        ):
            return
        components = completed_components(transcript)
        query = select(Curriculum.id).where(
            Curriculum.course_id == user.course_id,
            Curriculum.code == transcript.curriculum_code,
        )
        if transcript.valid_from is not None:
            query = query.where(Curriculum.valid_from == transcript.valid_from)
        matches = (await self._session.scalars(query.limit(2))).all()
        user.curriculum_id = matches[0] if len(matches) == 1 else None
        if user.curriculum_id is None:
            code = transcript.curriculum_code
            match = "ambiguous" if matches else "not_found"
            log_result(
                course_id=user.course_id,
                curriculum_code=code
                if re.fullmatch(r"[0-9]{1,6}(?:(?:/-?|-)[0-9]{1,2})?", code)
                else None,
                curriculum_valid_from=transcript.valid_from,
                curriculum_match="missing_course" if user.course_id is None else match,
            )
        user.transcript_synced_at = synced_at
        await self.clear(user.id)
        approvals = [
            {
                "user_id": user.id,
                "subject_code": normalize(item.code),
                "semester": item.semester,
                "hours": item.hours,
            }
            for item in transcript.components
            if item.status == TranscriptStatus.APR
        ]
        if approvals:
            await self._session.execute(insert(TranscriptApproval), approvals)
        if components:
            known = await self._session.scalars(
                select(Subject.code).where(Subject.code.in_(list(components)))
            )
            rows = [
                {
                    "user_id": user.id,
                    "subject_code": code,
                    "status": CompletedSubjectStatus(components[code].status.value),
                    "grade": components[code].grade,
                }
                for code in known
            ]
            if len(rows) < len(components):
                event(
                    "transcript.unknown_subjects",
                    skipped_count=len(components) - len(rows),
                )
            if rows:
                await self._session.execute(insert(UserCompletedSubject), rows)
        if pending_conflicts and (
            user.grades_synced_at is None
            or user.grades_synced_at < pending_conflicts[0]
        ):
            report_time, conflicts = pending_conflicts
            resolved = grades_by_classroom(transcript, conflicts)
            await ClassroomRepository(self._session).save_grades(
                user, (), report_time, resolved
            )
        if sync_grades:
            await ClassroomRepository(self._session).fill_missing_grades(
                user.id, transcript_grades(transcript)
            )
