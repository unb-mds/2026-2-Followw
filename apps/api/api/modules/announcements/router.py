import asyncio

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError
from redis.exceptions import RedisError

from api.cache import NoStore
from api.core.config import settings
from api.modules.auth.session import WebSessionDep
from api.redis import redis_client

router = APIRouter()


class Announcement(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=2000)


_announcements = TypeAdapter(list[Announcement])


@router.get("/announcements", dependencies=[NoStore], summary="Avisos do Followw")
async def announcements(session: WebSessionDep) -> list[Announcement]:
    client = redis_client()
    if client is None:
        return []
    try:
        async with asyncio.timeout(settings.redis_timeout_seconds):
            raw = await client.get("followw:announcements")
        return _announcements.validate_json(raw) if raw else []
    except TimeoutError, RedisError, ValidationError:
        return []
