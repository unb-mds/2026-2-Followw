import asyncio
from collections.abc import AsyncGenerator
from contextlib import AsyncExitStack, suppress
from datetime import UTC, datetime
from time import perf_counter
from typing import Annotated
from uuid import uuid4
from weakref import WeakValueDictionary

import httpx
from fastapi import Depends, HTTPException, Request, Response, status
from sigaa_client import Credentials, SigaaClient, SigaaError, SigaaPublicClient

from api.cookies import (
    read_access_cookie,
    read_refresh_cookie,
    set_access_cookie,
    set_refresh_cookie,
)
from api.db.main import DatabaseDep
from api.logger import event, operation
from api.modules.oauth.auth import authenticate_bearer
from api.modules.oauth.scopes import FULL_ACCESS, AccessPolicy
from api.sigaa_transport import sigaa_transport


class _SessionLock(asyncio.Lock):
    async def acquire(self) -> bool:
        started = perf_counter()
        try:
            await super().acquire()
        except asyncio.CancelledError:
            event(
                "sigaa.lock.cancelled",
                lock_wait_ms=round((perf_counter() - started) * 1000, 2),
            )
            raise
        self._acquired_at = perf_counter()
        self._wait_ms = round((self._acquired_at - started) * 1000, 2)
        return True

    def release(self) -> None:
        super().release()
        # Em rotas sem sync, a liberação pode ocorrer depois de request.completed.
        event(
            "sigaa.lock.released",
            lock_wait_ms=self._wait_ms,
            lock_held_ms=round((perf_counter() - self._acquired_at) * 1000, 2),
        )


_session_locks: WeakValueDictionary[
    tuple[asyncio.AbstractEventLoop, str], asyncio.Lock
] = WeakValueDictionary()


def sigaa_session_lock(token: str) -> asyncio.Lock:
    """O contexto de navegação pertence ao JSESSIONID, mesmo entre requisições."""
    key = (asyncio.get_running_loop(), token)
    return _session_locks.setdefault(key, _SessionLock())


class SigaaConnection:
    """Abre um único `SigaaClient`, e só quando alguém precisa do SIGAA.

    Sem `session_token`, abrir o client já loga. Com `response`, é a conexão da
    requisição: abrir o client renova os cookies. Quem cria a conexão a fecha.
    """

    def __init__(
        self,
        credentials: Credentials,
        session_token: str | None = None,
        *,
        response: Response | None = None,
        session_id: str | None = None,
        started_at: datetime | None = None,
        access: AccessPolicy = FULL_ACCESS,
    ) -> None:
        self.credentials = credentials
        # Uma conexão sem sessão anterior abre uma nova sessão web.
        self.session_id = session_id or str(uuid4())
        self.started_at = started_at or datetime.now(UTC)
        self.access = access
        self._session_token = session_token
        self._response = response
        self._client: SigaaClient | None = None
        self._navigation_lock: asyncio.Lock | None = None
        self._opening = asyncio.Lock()
        self._resources = AsyncExitStack()

    @property
    def registration(self) -> str:
        return self.credentials.registration

    @property
    def authenticated(self) -> bool:
        """Há um access_token, lido do cookie ou criado nesta conexão."""
        return self._session_token is not None

    async def client(self) -> SigaaClient:
        async with self._opening:
            if self._client is not None:
                return self._client

            async with AsyncExitStack() as resources:
                if self._session_token is not None:
                    lock = sigaa_session_lock(self._session_token)
                    await lock.acquire()
                    self._navigation_lock = lock
                    resources.callback(self.release_navigation)
                client = SigaaClient(
                    credentials=self.credentials,
                    session_token=self._session_token,
                    on_session_renewed=self._renew,
                    transport=sigaa_transport(),
                )
                resources.push_async_callback(client.aclose)
                with operation("sigaa.connect", reused_session=self.authenticated):
                    token = self._session_token or await client.authenticate()
                self._renew(token)
                self._resources = resources.pop_all()
                self._client = client
                return client

    def release_navigation(self) -> None:
        """Libera a sessão ao terminar a navegação, sem fechar o cliente HTTP."""
        lock, self._navigation_lock = self._navigation_lock, None
        if lock is not None:
            lock.release()

    async def aclose(self, *, logout: bool = False) -> None:
        """Fecha o client; com `logout`, encerra antes a sessão no SIGAA."""
        async with self._opening:
            client, self._client = self._client, None
            async with self._resources:
                if client is not None and logout:
                    with (
                        suppress(SigaaError, httpx.HTTPError),
                        operation("sigaa.logout"),
                    ):
                        await client.logout()

    def _renew(self, token: str) -> None:
        self._session_token = token
        # Se a chamada ao SIGAA falhar, o handler do erro descarta estes cookies.
        if self._response is not None:
            set_refresh_cookie(
                self._response, self.credentials, self.session_id, self.started_at
            )
            set_access_cookie(self._response, token, self.registration)


def _cookie_connection(request: Request, response: Response) -> SigaaConnection | None:
    session = read_refresh_cookie(request)
    if session is None:
        return None
    return SigaaConnection(
        session.credentials,
        read_access_cookie(request, session.credentials.registration),
        response=response,
        session_id=session.session_id,
        started_at=session.started_at,
    )


async def get_optional_sigaa_connection(
    request: Request, response: Response
) -> AsyncGenerator[SigaaConnection | None]:
    """Sessão opcional das rotas públicas: usa apenas cookies e ignora OAuth."""
    if "authorization" in request.headers:
        yield None
        return
    connection = _cookie_connection(request, response)
    if connection is None:
        yield None
        return
    try:
        yield connection
    finally:
        await connection.aclose()


OptionalSigaaConnectionDep = Annotated[
    SigaaConnection | None, Depends(get_optional_sigaa_connection)
]


async def get_sigaa_connection(
    request: Request, response: Response, db: DatabaseDep
) -> AsyncGenerator[SigaaConnection]:
    if "authorization" in request.headers:
        access = await authenticate_bearer(request, db)
        connection = SigaaConnection(
            access.credentials,
            access.session_token,
            access=AccessPolicy(access.scopes),
        )
    else:
        connection = _cookie_connection(request, response)
        if connection is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated"
            )
    try:
        yield connection
    finally:
        await connection.aclose()


SigaaConnectionDep = Annotated[SigaaConnection, Depends(get_sigaa_connection)]


async def get_sigaa_client(connection: SigaaConnectionDep) -> SigaaClient:
    return await connection.client()


SigaaClientDep = Annotated[SigaaClient, Depends(get_sigaa_client)]


async def get_sigaa_public_client() -> AsyncGenerator[SigaaPublicClient]:
    async with SigaaPublicClient(transport=sigaa_transport()) as client:
        yield client


SigaaPublicClientDep = Annotated[SigaaPublicClient, Depends(get_sigaa_public_client)]
