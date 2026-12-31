import logging
from collections.abc import Awaitable, Callable

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse
from sigaa_client import (
    AuthenticationFailed,
    ClassroomNotFound,
    DocumentUnavailable,
    EnrollmentClassroomNotFound,
    EnrollmentNotFound,
    EnrollmentProcessing,
    EnrollmentRejected,
    EnrollmentRejectionReason,
    EnrollmentUnavailable,
    GradesUnavailable,
    InstitutionalEvaluationAlreadyAnswered,
    InstitutionalEvaluationInvalidAnswer,
    InstitutionalEvaluationNotFound,
    InstitutionalEvaluationRejected,
    InstitutionalEvaluationWriteUnconfirmed,
    InternshipNotFound,
    LinkChoiceRequired,
    MaterialNotFound,
    MissingProfilePhoto,
    NewsNotFound,
    RestaurantStatementProcessing,
    SigaaError,
    SigaaSearchError,
    lookup_key,
)
from unb_browser import UnbBrowserError

from api.cookies import clear_cookies
from api.db.units import UnitNotFound
from api.logger import error_fields, event, log_parse_error, log_result, route_template
from api.modules.oauth.auth import is_bearer_request

Handler = Callable[[Request, Exception], Awaitable[JSONResponse]]


def _error(status_code: int, detail: str | None = None) -> Handler:
    """Responde com `detail` fixo, ou com a mensagem da própria exceção."""

    async def handle(request: Request, error: Exception) -> JSONResponse:
        if status_code >= 500:
            log_parse_error(error, route=route_template(request.scope))
            event("origin.failed", level=logging.WARNING, **error_fields(error))
        return JSONResponse({"detail": detail or str(error)}, status_code=status_code)

    return handle


async def _authentication_failed(request: Request, __: Exception) -> JSONResponse:
    if is_bearer_request(request):
        return JSONResponse(
            {"detail": "Invalid credentials"},
            status_code=401,
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        )
    # A senha não vale mais: a sessão guardada nos cookies também não.
    response = JSONResponse({"detail": "Invalid credentials"}, status_code=401)
    clear_cookies(response)
    return response


async def _link_choice_required(_: Request, __: Exception) -> JSONResponse:
    # o vínculo da sessão sumiu do SIGAA: só entrando de novo para escolher outro
    response = JSONResponse({"detail": "Not authenticated"}, status_code=401)
    clear_cookies(response)
    return response


async def _document_unavailable(request: Request, error: Exception) -> JSONResponse:
    missing_photo = isinstance(error, MissingProfilePhoto)
    message = lookup_key(str(error))
    # A resposta do SIGAA pode incluir dados do discente.
    reason = "document_unavailable"
    if missing_photo:
        reason = "missing_profile_photo"
    elif "processamento das matriculas" in message:
        if route_template(request.scope) in ("/me/transcript", "/me/grades"):
            return await _enrollment_processing(request, error)
        reason = "enrollment_processing"
    elif "vinculo ativo" in message or "vinculo inativo" in message:
        reason = "document_enrollment_restriction"
    elif "nao esta matriculad" in message or "sem matricula" in message:
        reason = "document_not_enrolled"
    elif "pendencia" in message:
        reason = "document_pending_requirements"
    elif "temporariamente indisponivel" in message:
        reason = "document_temporarily_unavailable"
    log_result(
        error_type=type(error).__name__,
        reason=reason,
    )
    detail = (
        "Não foi possível emitir a carteirinha pois você não possui foto de perfil."
        if missing_photo
        else f"Não foi possível emitir o documento: {error}"
    )
    return JSONResponse({"detail": detail}, status_code=422)


ENROLLMENT_REJECTION_MESSAGES: dict[EnrollmentRejectionReason, str] = {
    EnrollmentRejectionReason.RESERVED_CLASSROOM: (
        "Esta turma está reservada para matrizes curriculares específicas."
    ),
    EnrollmentRejectionReason.ALREADY_REQUESTED: (
        "Você já solicitou matrícula nesta turma."
    ),
    EnrollmentRejectionReason.VACATION_ALREADY_TAKEN: (
        "Segundo o SIGAA, você já cursou uma turma de férias neste período."
    ),
    EnrollmentRejectionReason.SCHEDULE_CONFLICT: (
        "Há choque de horários com outra turma solicitada."
    ),
    EnrollmentRejectionReason.MISSING_PREREQUISITE: (
        "Você não possui os pré-requisitos necessários para esta disciplina."
    ),
    EnrollmentRejectionReason.TERMS_NOT_ACCEPTED: (
        "É necessário aceitar os termos de matrícula para continuar."
    ),
    EnrollmentRejectionReason.INVALID_CONFIRMATION_DATA: (
        "Dados de confirmação incorretos no SIGAA."
    ),
    EnrollmentRejectionReason.REMOVAL_UNAVAILABLE: (
        "Não é possível remover a solicitação desta turma."
    ),
    EnrollmentRejectionReason.UNKNOWN: "O SIGAA recusou a operação de matrícula.",
}


async def _enrollment_rejected(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, EnrollmentRejected)
    log_result(error_type=type(error).__name__, reason=error.reason.value)
    detail = ENROLLMENT_REJECTION_MESSAGES.get(
        error.reason, ENROLLMENT_REJECTION_MESSAGES[EnrollmentRejectionReason.UNKNOWN]
    )
    return JSONResponse({"detail": detail}, status_code=422)


ENROLLMENT_PROCESSING_MESSAGE = (
    "O SIGAA está processando as matrículas no momento. Aguarde o fim do processamento."
)


async def _enrollment_processing(_: Request, error: Exception) -> JSONResponse:
    log_result(error_type=type(error).__name__, reason="enrollment_processing")
    return JSONResponse({"detail": ENROLLMENT_PROCESSING_MESSAGE}, status_code=409)


async def _enrollment_unavailable(_: Request, error: Exception) -> JSONResponse:
    # Só os avisos que o sigaa-client ainda não reconhece precisam do texto.
    if not isinstance(error, EnrollmentNotFound):
        log_result(error_type=type(error).__name__, sigaa_message=str(error))
    return JSONResponse(
        {"detail": "Operação de matrícula indisponível no SIGAA."}, status_code=422
    )


# O Starlette escolhe o handler pela classe mais específica da exceção. Sessão do
# SIGAA que morre mesmo após o relogin é falha da origem (502), não do login.
EXCEPTION_HANDLERS: dict[type[Exception], Handler] = {
    AuthenticationFailed: _authentication_failed,
    LinkChoiceRequired: _link_choice_required,
    ClassroomNotFound: _error(404, "Classroom not found"),
    EnrollmentClassroomNotFound: _error(
        404, "Turma não encontrada na oferta de matrícula."
    ),
    EnrollmentRejected: _enrollment_rejected,
    EnrollmentProcessing: _enrollment_processing,
    GradesUnavailable: _enrollment_processing,
    RestaurantStatementProcessing: _enrollment_processing,
    EnrollmentUnavailable: _enrollment_unavailable,
    InternshipNotFound: _error(404, "Internship not found"),
    InstitutionalEvaluationNotFound: _error(404),
    InstitutionalEvaluationAlreadyAnswered: _error(409, "Avaliação já respondida."),
    InstitutionalEvaluationInvalidAnswer: _error(422),
    InstitutionalEvaluationRejected: _error(422),
    InstitutionalEvaluationWriteUnconfirmed: _error(
        502,
        "O SIGAA não confirmou a gravação. Confira o estado da avaliação antes de tentar novamente.",
    ),
    NewsNotFound: _error(404, "News not found"),
    MaterialNotFound: _error(404, "Material not found"),
    SigaaSearchError: _error(422),
    UnitNotFound: _error(422),
    DocumentUnavailable: _document_unavailable,
    SigaaError: _error(502, "SIGAA is unavailable"),
    httpx.HTTPError: _error(502, "SIGAA is unavailable"),
    UnbBrowserError: _error(502, "UnB website is unavailable"),
}

# Respostas documentadas pelas rotas autenticadas no SIGAA.
SIGAA_ERRORS = {
    401: {"description": "Credenciais ausentes ou inválidas."},
    502: {"description": "SIGAA indisponível."},
}
PROCESSING_ERRORS = {
    **SIGAA_ERRORS,
    409: {"description": "Matrículas em processamento no SIGAA."},
}
