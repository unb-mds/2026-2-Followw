from typing import Annotated
from uuid import UUID

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness
from api.db.models import User
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    ClassroomService,
    grades_freshness,
    sync_grades,
)
from api.modules.me.profile import profile_freshness, sync_profile
from api.modules.me.repository import UserRepository
from api.modules.me.subjects_repository import CompletedSubjects, SubjectsRepository
from api.sync import Cached, Sync, SyncDep


def past_grades_freshness() -> Freshness:
    # Sem turma até a oferta não há menção nova a esperar.
    return Freshness.FROZEN


class SubjectsService:
    def __init__(self, sync: SyncDep) -> None:
        self._sync = sync

    async def get_subjects(self) -> CompletedSubjects:
        registration = self._sync.registration

        async def profile(session: AsyncSession) -> Cached[UUID] | None:
            user = await UserRepository(session).get_by_registration(registration)
            if user is None or user.profile_synced_at is None:
                return None
            return Cached(
                user.id,
                user.profile_synced_at,
                profile_freshness(user.profile_synced_at),
            )

        # O sync do perfil é o que lê os CUMP do histórico.
        user_id = await self._sync.resolve(sync_profile, None, profile)
        return await completed_subjects(self._sync, user_id)


async def completed_subjects(sync: Sync, user_id: UUID) -> CompletedSubjects:
    """Sincroniza turmas e menções e lê as matérias concluídas."""
    await ClassroomService(sync).sync_links()

    async def load(session: AsyncSession) -> Cached[CompletedSubjects] | None:
        user = await session.get(User, user_id)
        if user is None or user.classrooms_synced_at is None:
            return None
        classrooms = ClassroomRepository(session)
        links = await classrooms.list_student_links(
            user_id, await classrooms.offer_semester()
        )
        synced_at = user.grades_synced_at if links else user.classrooms_synced_at
        if synced_at is None:
            return None
        freshness = grades_freshness(synced_at) if links else past_grades_freshness()
        subjects = await SubjectsRepository(session).completed(user_id, links)
        return Cached(subjects, synced_at, freshness)

    return await sync.resolve(sync_grades, None, load)


SubjectsServiceDep = Annotated[SubjectsService, Depends()]
