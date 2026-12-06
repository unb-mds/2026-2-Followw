import asyncio

from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff

from api.core.config import settings

_client: tuple[asyncio.AbstractEventLoop, Redis] | None = None

# Na Vercel a instância congela entre requisições: conexão parada há tanto é testada antes.
_HEALTH_CHECK_SECONDS = 30


def redis_client() -> Redis | None:
    global _client
    if not settings.redis_url:
        return None

    # O pool de conexões é reaproveitado, mas não pode atravessar event loops.
    loop = asyncio.get_running_loop()
    if _client is None or _client[0] is not loop:
        _client = (loop, _connect(settings.redis_url))
    return _client[1]


def _connect(url: str) -> Redis:
    # Sem retentativa: quem chama tem prazo curto e segue sem o Redis.
    return Redis.from_url(
        url,
        retry=Retry(NoBackoff(), 0),
        health_check_interval=_HEALTH_CHECK_SECONDS,
    )
