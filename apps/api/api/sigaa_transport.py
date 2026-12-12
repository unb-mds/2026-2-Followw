import asyncio
from weakref import WeakKeyDictionary

import httpx

_POOL_LIMITS = httpx.Limits(
    max_connections=None, max_keepalive_connections=20, keepalive_expiry=60
)
_pools: WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncHTTPTransport] = (
    WeakKeyDictionary()
)


class _SharedPool(httpx.AsyncBaseTransport):
    """Conexões TLS reaproveitadas entre os clients; cookies seguem em cada client."""

    def __init__(self, pool: httpx.AsyncHTTPTransport) -> None:
        self._pool = pool

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        return await self._pool.handle_async_request(request)

    async def aclose(self) -> None:
        """O pool vive com o processo: fechar um client não derruba os outros."""


def sigaa_transport() -> httpx.AsyncBaseTransport:
    loop = asyncio.get_running_loop()
    pool = _pools.get(loop)
    if pool is None:
        pool = _pools[loop] = httpx.AsyncHTTPTransport(limits=_POOL_LIMITS)
    return _SharedPool(pool)


async def close_sigaa_transport() -> None:
    """Fecha as conexões do pool deste loop; o próximo client abre um novo."""
    pool = _pools.pop(asyncio.get_running_loop(), None)
    if pool is not None:
        await pool.aclose()
