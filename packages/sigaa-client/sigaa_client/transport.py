from typing import Self

import httpx

from .config import CAS_BASE_URL

_CAS_HOST = httpx.URL(CAS_BASE_URL).host
# O CAS encerra conexões ociosas em ~5s; o SIGAA reaproveita além de 120s.
_SIGAA_KEEPALIVE_EXPIRY = 60.0
_CAS_KEEPALIVE_EXPIRY = 3.0


class SharedTransport(httpx.AsyncBaseTransport):
    """Visão do pool passada a cada client; fechar o client não fecha o pool."""

    def __init__(self, pool: SigaaPool | httpx.AsyncBaseTransport) -> None:
        self._pool = pool

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        return await self._pool.handle_async_request(request)

    async def aclose(self) -> None:
        pass


class SigaaPool:
    """Pool TLS compartilhado entre clients, com keep-alive ajustado por host."""

    def __init__(
        self,
        *,
        max_connections: int | None = 200,
        max_keepalive_connections: int | None = 20,
    ) -> None:
        self._default = httpx.AsyncHTTPTransport(
            limits=httpx.Limits(
                max_connections=max_connections,
                max_keepalive_connections=max_keepalive_connections,
                keepalive_expiry=_SIGAA_KEEPALIVE_EXPIRY,
            )
        )
        self._cas = httpx.AsyncHTTPTransport(
            limits=httpx.Limits(
                max_connections=max_connections,
                max_keepalive_connections=max_keepalive_connections,
                keepalive_expiry=_CAS_KEEPALIVE_EXPIRY,
            )
        )

    def transport(self) -> httpx.AsyncBaseTransport:
        return SharedTransport(self)

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        pool = self._cas if request.url.host == _CAS_HOST else self._default
        return await pool.handle_async_request(request)

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        try:
            await self._default.aclose()
        finally:
            await self._cas.aclose()
