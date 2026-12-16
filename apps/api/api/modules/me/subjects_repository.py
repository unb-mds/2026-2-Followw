import enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.enums import CompletedSubjectStatus
from api.db.models import OwnLink, Subject, UserCompletedSubject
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


class SubjectsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def completed(self, user_id: UUID, links: list[OwnLink]) -> CompletedSubjects:
        """A aprovação na turma prevalece sobre aproveitamentos e dispensas."""
        transcript = await self._session.execute(
            select(
                UserCompletedSubject.subject_code, UserCompletedSubject.status
            ).where(UserCompletedSubject.user_id == user_id)
        )
        statuses = {
            normalize(code): SubjectStatus.DISPENSED
            if status == CompletedSubjectStatus.DISP
            else SubjectStatus.FULFILLED
            for code, status in transcript
        } | {
            normalize(link.row.classroom.subject_code): SubjectStatus.APPROVED
            for link in links
            if link.row.grade and link.row.grade.approved
        }
        if not statuses:
            return {}
        rows = await self._session.execute(
            select(Subject.code, Subject.hours).where(Subject.code.in_(statuses))
        )
        hours = {normalize(code): value for code, value in rows}
        return {
            code: CompletedSubject(status=status, hours=hours.get(code))
            for code, status in sorted(statuses.items())
        }
