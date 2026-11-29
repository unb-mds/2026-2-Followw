import enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import OwnLink, Subject
from api.modules.me.transcript import TranscriptRepository
from api.schemas import normalize


class SubjectStatus(str, enum.Enum):
    # Aprovada numa turma (SS, MS ou MM).
    APPROVED = "approved"
    # Cumprida (CUMP) no histórico acadêmico.
    FULFILLED = "fulfilled"


class CompletedSubject(BaseModel):
    model_config = ConfigDict(frozen=True)

    status: SubjectStatus
    hours: int | None


type CompletedSubjects = dict[str, CompletedSubject]


class SubjectsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def completed(self, user_id: UUID, links: list[OwnLink]) -> CompletedSubjects:
        """As concluídas pelo aluno; a aprovação numa turma prevalece sobre o CUMP.

        `links`: vínculos de aluno até a oferta (`list_student_links`).
        """
        statuses = {
            normalize(code): SubjectStatus.FULFILLED
            for code in await TranscriptRepository(self._session).completed(user_id)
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
