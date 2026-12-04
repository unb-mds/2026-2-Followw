import asyncio

from redis.asyncio import Redis

from api.core.config import settings

_client: tuple[asyncio.AbstractEventLoop, Redis] | None = None


def redis_client() -> Redis | None:
    global _client
    if not settings.redis_url:
        return None

    # O pool de conexões é reaproveitado, mas não pode atravessar event loops.
    loop = asyncio.get_running_loop()
    if _client is None or _client[0] is not loop:
        _client = (loop, Redis.from_url(settings.redis_url))
    return _client[1]
