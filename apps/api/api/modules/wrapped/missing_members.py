"""Falhas temporárias por vínculo, sem gravar uma lista vazia de participantes."""

import asyncio
from time import monotonic
from uuid import UUID

from redis.exceptions import RedisError

from api.core.config import settings
from api.db.models import OwnLink
from api.redis import redis_client

_PAUSE_SECONDS = 300
_PAUSED_VALUES = (b"1", "1")
_local: dict[UUID, float] = {}


def _key(link_id: UUID) -> str:
    return f"followw:{settings.environment}:wrapped:members:{link_id}"


async def mark_unavailable(link_id: UUID) -> None:
    now = monotonic()
    for key in [key for key, until in _local.items() if until <= now]:
        del _local[key]
    _local[link_id] = now + _PAUSE_SECONDS
    if redis := redis_client():
        try:
            async with asyncio.timeout(settings.redis_timeout_seconds):
                await redis.set(_key(link_id), "1", ex=_PAUSE_SECONDS)
        except TimeoutError, RedisError:
            pass


async def unavailable_members(links: list[OwnLink]) -> set[UUID]:
    now = monotonic()
    unavailable = set()
    pending = {}
    for link in links:
        row = link.row
        if row.classroom.members_synced_at is not None:
            continue
        if _local.get(row.id, 0) > now:
            unavailable.add(row.classroom_id)
        else:
            pending[row.id] = row.classroom_id
    if pending and (redis := redis_client()):
        try:
            async with asyncio.timeout(settings.redis_timeout_seconds):
                flags = await redis.mget([_key(key) for key in pending])
            unavailable.update(
                cid
                for cid, flag in zip(pending.values(), flags, strict=True)
                if flag in _PAUSED_VALUES
            )
        except TimeoutError, RedisError:
            pass
    return unavailable
