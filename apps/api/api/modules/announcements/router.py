from fastapi import APIRouter, status

from api.cache import NoStore
from api.db.main import DatabaseDep
from api.modules.announcements.service import (
    Announcement,
    AnnouncementId,
    mark_as_read,
    unread_announcements,
)
from api.modules.auth.session import WebSessionDep

router = APIRouter()


@router.get(
    "/announcements", dependencies=[NoStore], summary="Avisos não lidos do usuário"
)
async def announcements(session: WebSessionDep, db: DatabaseDep) -> list[Announcement]:
    return await unread_announcements(db, session.credentials.registration)


@router.post(
    "/announcements/{announcement_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Marcar aviso como lido",
    responses={503: {"description": "Avisos indisponíveis."}},
)
async def read_announcement(
    announcement_id: AnnouncementId, session: WebSessionDep, db: DatabaseDep
) -> None:
    await mark_as_read(db, session.credentials.registration, announcement_id)
