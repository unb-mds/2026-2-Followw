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
from api.logger import event
from api.modules.classrooms.repository import ClassroomRepository
from api.schemas import normalize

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


def transcript_grades(transcript: Transcript) -> list[ClassroomGrade]:
    """Extrai menções consolidadas por `(código, semestre)`, descartando conflitos."""
    grades: dict[tuple[str, str], Grade | None] = {}
    for item in transcript.components:
        if (
            item.status not in GRADED_TRANSCRIPT_STATUSES
            or item.semester is None
            or item.grade is None
        ):
            continue
        key = (normalize(item.code), item.semester)
        if key in grades and grades[key] != item.grade:
            grades[key] = None
        else:
            grades[key] = item.grade
    return [
        ClassroomGrade(subject_code=code, semester=semester, grade=grade)
        for (code, semester), grade in grades.items()
        if grade is not None
    ]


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
        matches = (
            await self._session.scalars(
                select(Curriculum.id)
                .where(
                    Curriculum.course_id == user.course_id,
                    Curriculum.code == transcript.curriculum_code,
                    Curriculum.valid_from == transcript.valid_from,
                )
                .limit(2)
            )
        ).all()
        user.curriculum_id = matches[0] if len(matches) == 1 else None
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
        if sync_grades:
            await ClassroomRepository(self._session).fill_missing_grades(
                user.id, transcript_grades(transcript)
            )
