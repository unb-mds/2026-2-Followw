"""Pausas temporárias de participantes por vínculo e de menções por matrícula."""

import asyncio
import hmac
from time import monotonic
from uuid import UUID

from redis.exceptions import RedisError
from sigaa_client import GradesUnavailable

from api.core.config import settings
from api.crypto import derive_key
from api.db.models import OwnLink
from api.redis import redis_client

_PAUSE_SECONDS = 300
_PAUSED_VALUES = (b"1", "1")
_local: dict[str, float] = {}


def _key(link_id: UUID) -> str:
    return f"followw:{settings.environment}:wrapped:members:{link_id}"


async def mark_unavailable(link_id: UUID) -> None:
    await _mark(_key(link_id))


def _grades_key(registration: str) -> str:
    digest = hmac.digest(derive_key("followw:grades"), registration.encode(), "sha256")
    return f"followw:{settings.environment}:wrapped:grades:{digest.hex()}"


async def pause_grades(registration: str) -> None:
    await _mark(_grades_key(registration))


async def _mark(key: str) -> None:
    now = monotonic()
    for expired in [key for key, until in _local.items() if until <= now]:
        del _local[expired]
    _local[key] = now + _PAUSE_SECONDS
    if redis := redis_client():
        try:
            async with asyncio.timeout(settings.redis_timeout_seconds):
                await redis.set(key, "1", ex=_PAUSE_SECONDS)
        except TimeoutError, RedisError:
            pass


async def unavailable_members(
    links: list[OwnLink], *, check_grades_for: str | None = None
) -> set[UUID]:
    """Consulta as pausas em lote. Só o progresso precisa conferir menções pendentes."""
    pending = {
        _key(link.row.id): link.row.classroom_id
        for link in links
        if link.row.classroom.members_synced_at is None
    }
    keys = list(pending)
    grades_key = _grades_key(check_grades_for) if check_grades_for else None
    if grades_key:
        keys.append(grades_key)
    paused = await _paused(keys)
    if grades_key in paused:
        raise GradesUnavailable()
    return {cid for key, cid in pending.items() if key in paused}


async def _paused(keys: list[str]) -> set[str]:
    now = monotonic()
    paused = {key for key in keys if _local.get(key, 0) > now}
    pending = [key for key in keys if key not in paused]
    if pending and (redis := redis_client()):
        try:
            async with asyncio.timeout(settings.redis_timeout_seconds):
                flags = await redis.mget(pending)
            paused.update(
                key
                for key, flag in zip(pending, flags, strict=True)
                if flag in _PAUSED_VALUES
            )
        except TimeoutError, RedisError:
            pass
    return paused
