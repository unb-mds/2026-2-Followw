from datetime import UTC, datetime

from sigaa_client import Credentials
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.main import Database
from api.db.models import (
    ClassroomParticipant,
    LessonAttendance,
    OAuthClient,
    OAuthGrant,
    TranscriptApproval,
    UserBadge,
    UserCompletedSubject,
    UserDataDeletion,
)
from api.modules.me.repository import UserRepository
from api.sigaa import SigaaConnection


async def delete_account_data(db: Database, credentials: Credentials) -> None:
    # Login próprio: um cookie de antes de uma troca de senha não exclui nada.
    fresh = SigaaConnection(credentials)
    try:
        await fresh.client()
    finally:
        await fresh.aclose(logout=True)
    registration = credentials.registration

    async def erase(session: AsyncSession) -> None:
        users = UserRepository(session)
        await users.register(registration)
        user = await users.get_by_registration(registration, for_update=True)
        assert user is not None
        deletion = await session.get(UserDataDeletion, user.id)
        if deletion is None:
            deletion = UserDataDeletion(user_id=user.id)
            session.add(deletion)
        deletion.deleted_at = datetime.now(UTC)

        links = select(ClassroomParticipant.id).where(
            ClassroomParticipant.user_id == user.id
        )
        await session.execute(
            delete(LessonAttendance).where(
                LessonAttendance.classroom_participant_id.in_(links)
            )
        )
        await session.execute(
            update(ClassroomParticipant)
            .where(ClassroomParticipant.user_id == user.id)
            .values(
                grade=None,
                front_end_id=None,
                current=False,
                frequency_synced_at=None,
                frequency_status=None,
            )
        )
        await session.execute(
            delete(ClassroomParticipant).where(
                ClassroomParticipant.user_id == user.id,
                ClassroomParticipant.member.is_(False),
            )
        )
        # Apps antes das autorizações: a renovação trava o app e depois a autorização.
        await session.execute(
            delete(OAuthClient).where(OAuthClient.owner_id == user.id)
        )
        for model in (UserBadge, UserCompletedSubject, TranscriptApproval, OAuthGrant):
            await session.execute(delete(model).where(model.user_id == user.id))

        user.bio = user.curriculum_id = user.entry_semester = None
        user.integralization = user.workload = user.ira = user.mp = None
        user.level = user.status = user.registered_at = None
        user.profile_synced_at = user.classrooms_synced_at = None
        user.grades_synced_at = user.dashboard_synced_at = user.transcript_synced_at = (
            None
        )
        user.settings = {}

    await db.write(erase)
