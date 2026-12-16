from datetime import datetime
from uuid import UUID

from sigaa_client import Transcript, TranscriptStatus
from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Curriculum, Subject, User, UserCompletedSubject
from api.schemas import normalize


class TranscriptRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def clear(self, user_id: UUID) -> None:
        await self._session.execute(
            delete(UserCompletedSubject).where(UserCompletedSubject.user_id == user_id)
        )

    async def save(
        self, account: User, transcript: Transcript, synced_at: datetime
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
        components = {normalize(item.code): item for item in transcript.components}
        if not components:
            return
        known = await self._session.scalars(
            select(Subject.code).where(Subject.code.in_(list(components)))
        )
        rows = [
            {
                "user_id": user.id,
                "subject_code": code,
                "status": components[code].status,
                "grade": components[code].grade,
            }
            for code in known
        ]
        if rows:
            await self._session.execute(insert(UserCompletedSubject), rows)

    async def completed(self, user_id: UUID) -> set[str]:
        codes = await self._session.scalars(
            select(UserCompletedSubject.subject_code).where(
                UserCompletedSubject.user_id == user_id,
                UserCompletedSubject.status == TranscriptStatus.CUMP,
            )
        )
        return set(codes)
