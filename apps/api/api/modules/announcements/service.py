import asyncio
import logging

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    OnErrorOmit,
    TypeAdapter,
    ValidationError,
)
from redis.exceptions import RedisError

from api.core.config import settings
from api.logger import event
from api.redis import redis_client


class Announcement(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=2000)


_items = TypeAdapter(list[object])
_announcements = TypeAdapter(list[OnErrorOmit[Announcement]])


async def load_announcements() -> list[Announcement]:
    client = redis_client()
    if client is None:
        return []
    try:
        async with asyncio.timeout(settings.redis_timeout_seconds):
            raw = await client.get("followw:announcements")
        items = _items.validate_json(raw) if raw is not None else []
    except TimeoutError, RedisError:
        return []
    except ValidationError:
        event("announcements.invalid", level=logging.WARNING)
        return []

    valid = _announcements.validate_python(items)
    if len(valid) < len(items):
        event(
            "announcements.invalid",
            level=logging.WARNING,
            skipped_count=len(items) - len(valid),
        )
    return valid
