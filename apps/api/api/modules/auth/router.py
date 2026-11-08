from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field
from sigaa_client import Credentials

from api.cookies import is_native
from api.db.main import DatabaseDep
from api.errors import SIGAA_ERRORS
from api.modules.auth.account import start_account
from api.modules.auth.session import end_web_session
from api.rate_limit import limit_registration
from api.sigaa import SigaaConnection, SigaaConnectionDep
from api.sync.queue import JobQueueDep

router = APIRouter()


class SigaaLoginRequest(BaseModel):
    registration: str = Field(pattern=r"^[0-9]{9}$")
    password: str = Field(min_length=6, max_length=64)


@router.post("/sigaa", summary="Entrar com a conta do SIGAA")
async def sigaa_login(
    request: Request,
    body: SigaaLoginRequest,
    response: Response,
    db: DatabaseDep,
    queue: JobQueueDep,
):
    await limit_registration(body.registration)
    credentials = Credentials(registration=body.registration, password=body.password)
    connection = SigaaConnection(
        credentials, response=response, native=is_native(request)
    )
    try:
        await start_account(connection, db, queue)
    finally:
        await connection.aclose()

    return {"message": "Login successful"}


@router.post(
    "/sigaa/refresh",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Renovar a sessão do SIGAA",
    responses=SIGAA_ERRORS,
)
async def sigaa_refresh(
    connection: SigaaConnectionDep, db: DatabaseDep, queue: JobQueueDep
) -> None:
    """Renova o acesso e solicita a atualização dos dados do usuário."""
    await start_account(connection, db, queue)


@router.delete("/sigaa", summary="Sair do SIGAA")
async def sigaa_logout(request: Request, response: Response):
    await end_web_session(request, response)
    return {"message": "Logout successful"}
