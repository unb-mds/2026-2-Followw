from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from sigaa_client import RestaurantCredentials, RestaurantStatement
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile as MultipartFile

from api.cache import CacheControl, NoStore
from api.db.main import DatabaseDep
from api.downloads import attachment, printable
from api.errors import PROCESSING_ERRORS, SIGAA_ERRORS
from api.modules.auth.session import WebSessionDep, end_web_session
from api.modules.me.deletion import DeletionSurvey, delete_account_data
from api.modules.me.edit import edit_profile
from api.modules.me.export import AccountDataExport, export_account_data
from api.modules.me.followw_profile import (
    FollowwProfile,
    FollowwProfilePatch,
    read_followw_profile,
    save_followw_profile,
)
from api.modules.me.internships import (
    InternshipDetail,
    InternshipItem,
    filter_internships,
)
from api.modules.me.photo import MAX_PHOTO_BYTES, normalize_photo
from api.modules.me.profile import ProfileServiceDep, UserProfile
from api.modules.me.repository import MAX_PROFILE_BIO_LENGTH, current_registration
from api.modules.me.subjects import SubjectsServiceDep
from api.modules.me.subjects_repository import CompletedSubject, CompletedSubjects
from api.modules.oauth.redaction import json_response
from api.modules.oauth.scopes import Scope, oauth
from api.rate_limit import limit_data_export, limit_profile_edits, limit_registration
from api.sigaa import SigaaClientDep, SigaaConnection, SigaaConnectionDep

router = APIRouter()


@router.get(
    "/data",
    response_model=AccountDataExport,
    summary="Exportar dados pessoais do Followw",
    description="Retorna em JSON os dados pessoais armazenados no servidor para a conta autenticada. Restrito à sessão web.",
    responses={
        401: {"description": "Não autenticado ou requisição com OAuth."},
        404: {"description": "Nenhum dado armazenado para esta conta."},
    },
    dependencies=[NoStore],
)
async def get_account_data(
    session: WebSessionDep, db: DatabaseDep
) -> AccountDataExport:
    await limit_data_export(session.credentials.registration)
    exported = await export_account_data(db, session.credentials.registration)
    if exported is None:
        raise HTTPException(
            404, "Usuário não encontrado.", headers={"Cache-Control": "no-store"}
        )
    return exported


@router.delete(
    "/data",
    status_code=204,
    summary="Excluir dados pessoais do Followw",
    description="Confere a senha no SIGAA antes de excluir e encerra a sessão.",
    responses=SIGAA_ERRORS,
    dependencies=[NoStore],
)
async def erase_account_data(
    request: Request,
    response: Response,
    session: WebSessionDep,
    db: DatabaseDep,
    survey: DeletionSurvey | None = None,
) -> None:
    await limit_registration(session.credentials.registration)
    await delete_account_data(db, session.credentials, survey)
    await end_web_session(request, response)


_DOCUMENT_ERRORS = {
    **SIGAA_ERRORS,
    422: {"description": "O SIGAA recusou emitir o documento (ex.: perfil sem foto)."},
}
_PDF_RESPONSES = {
    **_DOCUMENT_ERRORS,
    200: {
        "content": {
            "application/pdf": {"schema": {"type": "string", "format": "binary"}}
        }
    },
}
_PRINTABLE_RESPONSES = {
    **_DOCUMENT_ERRORS,
    200: {"content": {"text/html": {"schema": {"type": "string"}}}},
}


@router.get(
    "",
    openapi_extra=oauth(Scope.PROFILE),
    response_model=UserProfile,
    summary="Consultar perfil do usuário",
    description="Com OAuth, retorna nome, matrícula, foto e curso. grades:read acrescenta IRA e MP.",
    responses=SIGAA_ERRORS,
)
async def get_me(
    service: ProfileServiceDep, response: Response
) -> UserProfile | Response:
    profile = await service.get_profile()
    if isinstance(profile, UserProfile):
        return profile
    return json_response(profile, response)


@router.get(
    "/subjects",
    openapi_extra=oauth(Scope.TRANSCRIPT),
    response_model=dict[str, CompletedSubject],
    summary="Consultar matérias concluídas",
    description="Aprovadas nas turmas, cumpridas ou dispensadas no histórico, pelo código da matéria.",
    responses=PROCESSING_ERRORS,
)
async def get_subjects(service: SubjectsServiceDep) -> CompletedSubjects:
    return await service.get_subjects()


@router.get(
    "/ru-statement",
    openapi_extra=oauth(Scope.RU),
    response_model=RestaurantStatement,
    summary="Consultar extrato, saldo e grupo do RU",
    responses=PROCESSING_ERRORS,
    dependencies=[NoStore],
)
async def get_statement(
    request: Request, connection: SigaaConnectionDep
) -> RestaurantStatement:
    if not CacheControl.parse(request.headers.get("Cache-Control")).no_cache:
        client = await connection.client()
        return await client.restaurant.get_restaurant_statement()

    fresh = SigaaConnection(connection.credentials)
    try:
        client = await fresh.client()
        return await client.restaurant.get_restaurant_statement()
    finally:
        await fresh.aclose(logout=True)


@router.get(
    "/ru-token",
    response_model=RestaurantCredentials,
    summary="Consultar o token da carteirinha estudantil",
    description="Token do QR code da carteirinha. A validade representa mês e ano, com o dia fixado em 1.",
    responses=_DOCUMENT_ERRORS,
    dependencies=[NoStore],
)
async def get_token(client: SigaaClientDep) -> RestaurantCredentials:
    return await client.restaurant.get_restaurant_credentials()


@router.post(
    "/student-card",
    response_class=Response,
    summary="Baixar a carteirinha estudantil em PDF",
    responses=_PDF_RESPONSES,
    dependencies=[NoStore],
)
async def get_student_card(client: SigaaClientDep, response: Response) -> Response:
    pdf = await client.documents.get_student_card_pdf()
    return attachment(pdf, "carteirinha.pdf", "application/pdf", response)


@router.post(
    "/transcript",
    openapi_extra=oauth(Scope.TRANSCRIPT),
    response_class=Response,
    summary="Baixar o histórico acadêmico em PDF",
    responses={**_PDF_RESPONSES, **PROCESSING_ERRORS},
    dependencies=[NoStore],
)
async def get_transcript(client: SigaaClientDep, response: Response) -> Response:
    pdf = await client.documents.get_transcript_pdf()
    return attachment(pdf, "historico.pdf", "application/pdf", response)


@router.post(
    "/enrollment-certificate",
    response_class=Response,
    summary="Emitir o atestado de matrícula para impressão",
    description="Documento em HTML autocontido, para visualizar e imprimir no navegador.",
    responses=_PRINTABLE_RESPONSES,
    dependencies=[NoStore],
)
async def get_enrollment_certificate(
    connection: SigaaConnectionDep, db: DatabaseDep, response: Response
) -> Response:
    registration = await current_registration(db, connection.registration)
    client = await connection.client()
    html = await client.documents.get_enrollment_certificate_html(registration)
    return printable(html, response)


@router.post(
    "/grades",
    response_class=Response,
    summary="Emitir o relatório de notas para impressão",
    description="Documento em HTML autocontido, para visualizar e imprimir no navegador.",
    responses={**_PRINTABLE_RESPONSES, **PROCESSING_ERRORS},
    dependencies=[NoStore],
)
async def get_grades_report(
    connection: SigaaConnectionDep, db: DatabaseDep, response: Response
) -> Response:
    registration = await current_registration(db, connection.registration)
    client = await connection.client()
    html = await client.documents.get_grades_html(registration)
    return printable(html, response)


@router.get(
    "/profile",
    response_model=FollowwProfile,
    summary="Consultar o perfil no Followw",
    description="Nome de exibição e emblemas resgatados, do mais recente ao mais antigo.",
    responses=SIGAA_ERRORS,
    dependencies=[NoStore],
)
async def get_followw_profile(
    connection: SigaaConnectionDep, db: DatabaseDep
) -> FollowwProfile:
    return await read_followw_profile(db, connection.registration)


@router.patch(
    "/profile",
    response_model=FollowwProfile,
    summary="Atualizar o perfil no Followw",
    responses=SIGAA_ERRORS,
)
async def update_followw_profile(
    body: FollowwProfilePatch,
    connection: SigaaConnectionDep,
    db: DatabaseDep,
) -> FollowwProfile:
    return await save_followw_profile(db, connection.registration, body)


@router.patch(
    "",
    openapi_extra=oauth(Scope.PROFILE_WRITE),
    response_model=UserProfile,
    summary="Atualizar foto ou bio no SIGAA",
    description=(
        "Omita a bio para preservá-la ou envie uma string vazia para limpá-la. "
        "A remoção da foto deve ser feita em uma requisição separada. "
        "Para substituir, envie um único JPEG ou PNG de até 4 MB. Com OAuth, a resposta segue os escopos de leitura do perfil."
    ),
    dependencies=[NoStore],
    responses={
        **SIGAA_ERRORS,
        413: {"description": "A foto enviada deve ter até 4 MB."},
    },
)
async def update_profile(
    request: Request,
    response: Response,
    photo_action: Annotated[Literal["keep", "replace", "remove"], Form()],
    connection: SigaaConnectionDep,
    db: DatabaseDep,
    bio: Annotated[str | None, Form()] = None,
    photo: Annotated[UploadFile | None, File()] = None,
) -> UserProfile | Response:
    form = await request.form()
    if len(form.getlist("photo")) > 1 or any(
        name != "photo" and isinstance(value, MultipartFile)
        for name, value in form.multi_items()
    ):
        raise HTTPException(422, "Envie somente um arquivo no campo photo.")
    if (photo_action == "replace") != (photo is not None):
        raise HTTPException(422, "Envie uma foto somente ao selecionar substituição.")
    if "bio" in form and bio is None:
        bio = ""
    if bio is not None:
        # multipart converte \n em \r\n; conta como o usuário digitou
        bio = bio.replace("\r\n", "\n")
        if len(bio) > MAX_PROFILE_BIO_LENGTH:
            raise HTTPException(
                422, f"A bio deve ter até {MAX_PROFILE_BIO_LENGTH} caracteres."
            )
    if photo_action == "remove" and bio is not None:
        raise HTTPException(
            422, "Remova a foto e edite a bio em requisições separadas."
        )
    if photo_action == "keep" and bio is None:
        raise HTTPException(422, "Informe uma alteração no perfil.")
    await limit_profile_edits(connection.registration)
    content = None
    if photo is not None:
        raw = await photo.read(MAX_PHOTO_BYTES + 1)
        content = await run_in_threadpool(normalize_photo, raw)
    profile = await edit_profile(
        connection, db, bio=bio, photo=content, remove_photo=photo_action == "remove"
    )
    if isinstance(profile, UserProfile):
        return profile
    return json_response(profile, response)


@router.get(
    "/internships",
    openapi_extra=oauth(Scope.INTERNSHIPS),
    response_model=list[InternshipItem],
    summary="Listar e buscar ofertas de estágio",
    description="Lista as ofertas de estágio disponíveis no mural do SIGAA. As vagas do curso do aluno vêm primeiro, seguidas pelas demais.",
    responses=SIGAA_ERRORS,
    dependencies=[NoStore],
)
async def list_internships(
    client: SigaaClientDep,
    q: Annotated[
        str | None,
        Query(
            description="Termo para filtrar ofertas de estágio pelo título.",
            max_length=100,
        ),
    ] = None,
) -> list[InternshipItem]:
    summaries = await client.internships.list_internships()
    return filter_internships(summaries, q)


@router.get(
    "/internships/{reference:path}",
    openapi_extra=oauth(Scope.INTERNSHIPS),
    response_model=InternshipDetail,
    summary="Consultar detalhes de uma oferta de estágio",
    description="Abre os dados completos da vaga a partir da referência obtida no mural.",
    responses={
        **SIGAA_ERRORS,
        404: {"description": "Oferta de estágio não encontrada ou mural alterado."},
    },
    dependencies=[NoStore],
)
async def get_internship(
    reference: str,
    client: SigaaClientDep,
) -> InternshipDetail:
    detail = await client.internships.get_internship(reference)
    return InternshipDetail.from_internship(detail, reference)
