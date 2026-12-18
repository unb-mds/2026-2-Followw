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
from api.logger import log_parse_error
from api.sigaa import sigaa_session_lock
from api.sigaa_transport import sigaa_transport

_SIGAA_LOGOUT_TIMEOUT = 1.0


async def web_session(request: Request) -> WebSession:
    """Sessão dos cookies, sem OAuth: para o que só a própria pessoa pode fazer."""
    session = read_refresh_cookie(request)
    if session is None or "authorization" in request.headers:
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
                sigaa_session_lock(session_token),
                SigaaClient(
                    session_token=session_token, transport=sigaa_transport()
                ) as client,
            ):
                await client.logout()
        except (SigaaError, httpx.HTTPError, TimeoutError) as error:
            log_parse_error(error)

    clear_cookies(response)
