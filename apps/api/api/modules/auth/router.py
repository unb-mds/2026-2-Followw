from fastapi import APIRouter, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sigaa_client import (
    AcademicLink,
    Credentials,
    LinkChoiceRequired,
    SigaaParseError,
)

from api.core.config import settings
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
    link: str | None = Field(
        default=None,
        pattern=r"^[0-9]{1,12}$",
        description="Vínculo escolhido, para contas com mais de um.",
    )


class LinkOption(BaseModel):
    id: str
    kind: str
    registration: str | None
    description: str
    active: bool
    supported: bool


class LinkList(BaseModel):
    links: list[LinkOption]


class LinkChoice(BaseModel):
    detail: LinkList


LINK_RESPONSES = {409: {"model": LinkChoice, "description": "Escolha o vínculo."}}


def _supported(link: AcademicLink) -> bool:
    # o app lê as telas de aluno; os outros vínculos ainda não funcionam
    return link.kind.casefold() == "discente"


def _choice(links: list[AcademicLink]) -> JSONResponse:
    """A lista vai só a quem acertou a senha; nada dela é guardado."""
    shown = [
        link
        for link in links
        if (settings.multiple_links_show_unsupported or _supported(link))
        and (settings.multiple_links_show_inactive or link.active)
    ]
    # filtrar tudo deixaria a pessoa sem explicação
    options = [
        LinkOption(**link.model_dump(), supported=_supported(link))
        for link in shown or links
    ]
    body = LinkChoice(detail=LinkList(links=options))
    return JSONResponse(
        body.model_dump(), status_code=409, headers={"Cache-Control": "no-store"}
    )


async def _log_in(
    credentials: Credentials, response: Response, db: DatabaseDep, queue: JobQueueDep
) -> None:
    connection = SigaaConnection(credentials, response=response)
    try:
        await start_account(connection, db, queue)
    finally:
        await connection.aclose()


@router.post("/sigaa", summary="Entrar com a conta do SIGAA", responses=LINK_RESPONSES)
async def sigaa_login(
    body: SigaaLoginRequest,
    response: Response,
    db: DatabaseDep,
    queue: JobQueueDep,
):
    await limit_registration(body.registration)
    credentials = Credentials(
        registration=body.registration,
        password=body.password,
        link=body.link if settings.multiple_links_enabled else None,
    )
    try:
        await _log_in(credentials, response, db, queue)
    except LinkChoiceRequired as error:
        if not settings.multiple_links_enabled:
            # desligado, o login falha como antes
            raise SigaaParseError("Conta com mais de um vínculo.") from None
        usable = [link for link in error.links if _supported(link) and link.active]
        automatic = settings.multiple_links_auto_select and body.link is None
        if not automatic or len(usable) != 1:
            return _choice(error.links)
        # só um dá para usar: não há o que perguntar
        chosen = credentials.model_copy(update={"link": usable[0].id})
        await _log_in(chosen, response, db, queue)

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
