from fastapi import APIRouter

from api.cache import NoStore
from api.modules.announcements.service import Announcement, load_announcements
from api.modules.auth.session import WebSessionDep

router = APIRouter()


@router.get("/announcements", dependencies=[NoStore], summary="Avisos do Followw")
async def announcements(session: WebSessionDep) -> list[Announcement]:
    return await load_announcements()
