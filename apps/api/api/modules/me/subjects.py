from typing import Annotated
from uuid import UUID

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness
from api.db.models import OwnLink, User
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    ClassroomService,
    grades_freshness,
    sync_grades,
)
from api.modules.me.profile import resolve_profile
from api.modules.me.subjects_repository import CompletedSubjects, SubjectsRepository
from api.modules.me.transcript_sync import resolve_transcript
from api.sync import Cached, Sync, SyncDep


def past_grades_freshness() -> Freshness:
    # Sem turma até a oferta não há menção nova a esperar.
    return Freshness.FROZEN


class SubjectsService:
    def __init__(self, sync: SyncDep) -> None:
        self._sync = sync

    async def get_subjects(self) -> CompletedSubjects:
        user = await resolve_profile(self._sync)
        await resolve_transcript(self._sync, user)
        links = await resolve_grades(self._sync, user.id)
        return await self._sync.db.read(
            lambda session: SubjectsRepository(session).completed(user.id, links)
        )


async def resolve_grades(sync: Sync, user_id: UUID) -> list[OwnLink]:
    """Sincroniza turmas e menções até a oferta mais recente."""
    await ClassroomService(sync).sync_links()

    async def load(session: AsyncSession) -> Cached[list[OwnLink]] | None:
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
        return Cached(links, synced_at, freshness)

    return await sync.resolve(sync_grades, None, load)


SubjectsServiceDep = Annotated[SubjectsService, Depends()]
