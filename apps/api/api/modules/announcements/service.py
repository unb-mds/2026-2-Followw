import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    OnErrorOmit,
    StringConstraints,
    TypeAdapter,
    ValidationError,
)
from redis.asyncio import Redis
from redis.exceptions import RedisError

from api.core.config import settings
from api.db.main import Database
from api.logger import event
from api.modules.me.repository import UserRepository
from api.redis import redis_client

_KEY = "followw:announcements"
# Aviso que a própria API endereça a quem se registra pela primeira vez.
WELCOME_ID = "welcome"

# O id entra na chave do Redis e na URL.
AnnouncementId = Annotated[
    str, StringConstraints(pattern=r"^[a-z0-9-]+$", max_length=100)
]


_https_url = TypeAdapter(HttpUrl)


def _valid_https_url(value: str) -> str:
    if value.startswith("https://"):
        _https_url.validate_python(value)
    return value


# Endereço https ou caminho do próprio site.
AnnouncementUrl = Annotated[
    str,
    StringConstraints(pattern=r"^(/|(https://|/)[^/\\\s]\S*)$", max_length=2000),
    AfterValidator(_valid_https_url),
]


class AnnouncementMedia(BaseModel):
    type: Literal["image", "video"]
    url: AnnouncementUrl
    alt: str = Field(default="", max_length=300, description="Descrição da mídia.")


class AnnouncementButton(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    label: str = Field(min_length=1, max_length=40)
    url: AnnouncementUrl | None = Field(
        default=None, description="Sem link, o botão só fecha o aviso."
    )


class Announcement(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: AnnouncementId
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=2000, description="Em markdown.")
    media: AnnouncementMedia | None = None
    buttons: list[AnnouncementButton] = Field(
        default=[AnnouncementButton(label="Entendi")],
        min_length=1,
        max_length=3,
        description="Na ordem de exibição; o último ganha destaque.",
    )


_items = TypeAdapter(list[object])
_announcements = TypeAdapter(list[OnErrorOmit[Announcement]])


def _users_key(announcement_id: str) -> str:
    return f"{_KEY}:{announcement_id}:users"


def _read_key(announcement_id: str) -> str:
    return f"{_KEY}:{announcement_id}:read"


async def unread_announcements(db: Database, registration: str) -> list[Announcement]:
    """Os avisos que têm o usuário na lista e que ele ainda não leu."""
    try:
        if redis_client() is None:
            return []
        async with _redis() as redis:
            published = await _published(redis)
    except TimeoutError, RedisError:
        event("announcements.unavailable", level=logging.WARNING)
        return []
    if not published:
        return []
    user_id = await _user_id(db, registration)
    if user_id is None:
        return []
    try:
        async with _redis() as redis, redis.pipeline(transaction=False) as pipe:
            for item in published:
                pipe.sismember(_users_key(item.id), str(user_id))
                pipe.sismember(_read_key(item.id), str(user_id))
            flags = await pipe.execute()
    except TimeoutError, RedisError:
        event("announcements.unavailable", level=logging.WARNING)
        return []
    return [
        item
        for item, listed, read in zip(published, flags[::2], flags[1::2], strict=True)
        if listed and not read
    ]


async def mark_as_read(db: Database, registration: str, announcement_id: str) -> None:
    user_id = await _user_id(db, registration)
    if user_id is None:
        return
    try:
        async with _redis() as redis:
            # Só destinatários entram na lista de lidos.
            if await redis.sismember(_users_key(announcement_id), str(user_id)):
                await redis.sadd(_read_key(announcement_id), str(user_id))
    except (TimeoutError, RedisError) as error:
        raise HTTPException(503, "Announcements unavailable") from error


async def welcome(user_id: UUID) -> None:
    """Endereça as boas-vindas, se publicadas; sem o Redis, o login segue sem elas."""
    try:
        async with _redis() as redis:
            if any(item.id == WELCOME_ID for item in await _published(redis)):
                await redis.sadd(_users_key(WELCOME_ID), str(user_id))
    except TimeoutError, RedisError:
        event("announcements.unavailable", level=logging.WARNING)


async def forget_user(user_id: UUID) -> None:
    """Tira das listas dos avisos publicados quem excluiu os dados."""
    try:
        async with _redis() as redis:
            published = await _published(redis)
            async with redis.pipeline(transaction=False) as pipe:
                for item in published:
                    pipe.srem(_users_key(item.id), str(user_id))
                    pipe.srem(_read_key(item.id), str(user_id))
                await pipe.execute()
    except TimeoutError, RedisError:
        event("announcements.unavailable", level=logging.WARNING)


@asynccontextmanager
async def _redis() -> AsyncIterator[Redis]:
    client = redis_client()
    if client is None:
        raise RedisError("Redis não configurado")
    async with asyncio.timeout(settings.redis_timeout_seconds):
        yield client


async def _user_id(db: Database, registration: str) -> UUID | None:
    user = await db.read(
        lambda session: UserRepository(session).get_by_registration(registration)
    )
    return user.id if user else None


async def _published(redis: Redis) -> list[Announcement]:
    raw = await redis.get(_KEY)
    try:
        items = _items.validate_json(raw) if raw is not None else []
    except ValidationError:
        event("announcements.invalid", level=logging.WARNING)
        return []

    by_id: dict[str, Announcement] = {}
    for announcement in _announcements.validate_python(items):
        by_id.setdefault(announcement.id, announcement)
    if len(by_id) < len(items):
        event(
            "announcements.invalid",
            level=logging.WARNING,
            skipped_count=len(items) - len(by_id),
        )
    return list(by_id.values())
