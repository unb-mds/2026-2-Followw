import asyncio
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, Request, Response
from sigaa_client import SigaaClient, SigaaError

from api.cookies import (
    WebSession,
    clear_cookies,
    read_access_cookie,
    read_refresh_cookie,
)
from api.db.main import DatabaseDep
from api.modules.me.repository import AccountDataExpired, UserRepository

_SIGAA_LOGOUT_TIMEOUT = 1.0


async def read_web_session(request: Request, db: DatabaseDep) -> WebSession | None:
    session = read_refresh_cookie(request)
    if session is None or "authorization" in request.headers:
        return None

    try:
        await db.read(
            lambda database_session: UserRepository(
                database_session
            ).check_account_data(session.credentials.registration, session.started_at)
        )
    except AccountDataExpired:
        return None
    return session


OptionalWebSessionDep = Annotated[WebSession | None, Depends(read_web_session)]


async def web_session(session: OptionalWebSessionDep) -> WebSession:
    """Sessão dos cookies, sem OAuth: para o que só a própria pessoa pode fazer."""
    if session is None:
        raise HTTPException(401, "Not authenticated")
    return session


WebSessionDep = Annotated[WebSession, Depends(web_session)]


async def end_web_session(request: Request, response: Response) -> None:
    """Encerra a sessão do SIGAA guardada nos cookies, se houver, e os apaga."""
    session = read_refresh_cookie(request)
    session_token = session and read_access_cookie(
        request, session.credentials.registration
    )
    if session_token is not None and not getattr(request.state, "rate_limited", False):
        try:
            async with (
                asyncio.timeout(_SIGAA_LOGOUT_TIMEOUT),
                SigaaClient(session_token=session_token) as client,
            ):
                await client.logout()
        except SigaaError, httpx.HTTPError, TimeoutError:
            pass

    clear_cookies(response)
