from datetime import datetime
from typing import Annotated, Self

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sigaa_client import VacationEnrollmentReceiptClassroom

from api.academic_calendar import now
from api.cache import NoStore
from api.cookies import clear_cookies
from api.db.main import DatabaseDep
from api.downloads import printable
from api.errors import SIGAA_ERRORS
from api.modules.enrollments.service import (
    enrollment_receipt_html,
    restricted_vacation_classrooms,
    submit_vacation_enrollment,
    vacation_receipt,
)
from api.sigaa import SigaaConnectionDep


def _forbid_oauth(request: Request) -> None:
    if "authorization" in request.headers:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operações de matrícula não são permitidas via OAuth.",
        )


router = APIRouter(dependencies=[NoStore, Depends(_forbid_oauth)])

MAX_CLASSROOMS = 20
_VACATION_SEMESTER_SUFFIX = ".4"


class EnrollmentClassroom(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3,4}[0-9]{4}$")]
    number: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10)
    ]
    semester: Annotated[str, StringConstraints(pattern=r"^[0-9]{4}\.[0-9]$")]

    @property
    def key(self) -> tuple[str, str, str]:
        return self.code, self.number.lstrip("0") or "0", self.semester


class EnrollmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classrooms: list[EnrollmentClassroom] = Field(
        default=[], max_length=MAX_CLASSROOMS, description="Turmas a solicitar."
    )
    removed: list[EnrollmentClassroom] = Field(
        default=[],
        max_length=MAX_CLASSROOMS,
        description="Turmas em processamento a retirar da solicitação.",
    )
    accept_terms: bool | None = Field(
        default=None,
        description="Aceite dos termos de matrícula em turma de férias.",
    )

    @model_validator(mode="after")
    def _consistent_changes(self) -> Self:
        if not self.classrooms and not self.removed:
            raise ValueError("Informe ao menos uma turma para solicitar ou retirar.")
        changes = [*self.removed, *self.classrooms]
        if len(changes) > MAX_CLASSROOMS:
            raise ValueError(f"Envie até {MAX_CLASSROOMS} operações por vez.")
        if any(
            not item.semester.endswith(_VACATION_SEMESTER_SUFFIX) for item in changes
        ):
            raise ValueError(
                "A matrícula pelo Followw está disponível apenas para turmas de férias."
            )
        if len({item.semester for item in changes}) > 1:
            raise ValueError("Envie turmas de um único semestre por solicitação.")
        if len({item.key for item in changes}) != len(changes):
            raise ValueError("Não repita a mesma turma na solicitação.")
        subjects = {(item.code, item.semester) for item in self.classrooms}
        if len(subjects) != len(self.classrooms):
            raise ValueError("Envie só uma turma por matéria em cada semestre.")
        return self


class EnrollmentSubmission(BaseModel):
    submitted_at: datetime
    classrooms: list[EnrollmentClassroom]
    removed: list[EnrollmentClassroom]
    partial_error: str | None = None


@router.post(
    "",
    status_code=201,
    summary="Solicitar ou atualizar a matrícula em turmas",
    description=(
        "Envia solicitações e remoções de matrícula de férias diretamente ao SIGAA."
    ),
    responses={
        **SIGAA_ERRORS,
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        200: {
            "model": EnrollmentSubmission,
            "description": "Lote interrompido. Apenas as operações confirmadas aparecem na resposta.",
        },
        404: {"description": "Turma não encontrada na oferta de matrícula."},
        422: {"description": "Matrícula indisponível ou recusada pelo SIGAA."},
    },
)
async def request_enrollment(
    body: EnrollmentRequest,
    connection: SigaaConnectionDep,
    db: DatabaseDep,
    response: Response,
) -> EnrollmentSubmission:
    confirmed, error, invalidated = await submit_vacation_enrollment(
        connection,
        db,
        classrooms=[item.key for item in body.classrooms],
        removed=[item.key for item in body.removed],
        accept_terms=body.accept_terms is not False,
    )
    if invalidated:
        # A resposta parcial substitui o 401 que descartaria a renovação da sessão.
        del response.headers["set-cookie"]
        clear_cookies(response)
    if error:
        response.status_code = 200
    return EnrollmentSubmission(
        submitted_at=now(),
        classrooms=body.classrooms[: max(0, confirmed - len(body.removed))],
        removed=body.removed[:confirmed],
        partial_error=error,
    )


class VacationReceipt(BaseModel):
    semester: str
    classrooms: tuple[VacationEnrollmentReceiptClassroom, ...]


@router.get(
    "/vacation",
    summary="Consultar as solicitações e os resultados de matrícula de férias",
    responses={
        **SIGAA_ERRORS,
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        422: {
            "description": "Comprovante de matrícula de férias indisponível no SIGAA."
        },
    },
)
async def get_vacation_receipt(connection: SigaaConnectionDep) -> VacationReceipt:
    receipt = await vacation_receipt(connection)
    return VacationReceipt(semester=receipt.semester, classrooms=receipt.classrooms)


class RestrictedClassroom(BaseModel):
    code: str
    number: str
    semester: str


@router.get(
    "/vacation/restrictions",
    summary="Consultar as turmas de férias restritas para o estudante",
    description=(
        "Turmas da oferta de férias que o SIGAA não deixa o estudante solicitar, "
        "como as reservadas para outras matrizes curriculares."
    ),
    responses={
        **SIGAA_ERRORS,
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        422: {"description": "Oferta de férias indisponível no SIGAA."},
    },
)
async def get_vacation_restrictions(
    connection: SigaaConnectionDep,
) -> list[RestrictedClassroom]:
    return [
        RestrictedClassroom(
            code=item.subject_code, number=item.number, semester=item.semester
        )
        for item in await restricted_vacation_classrooms(connection)
    ]


@router.post(
    "/receipt",
    response_class=Response,
    summary="Emitir o comprovante de matrícula para impressão",
    description=(
        "Emite o comprovante de matrícula no SIGAA (férias ou regular) e devolve o "
        "documento em HTML autocontido, para visualizar e imprimir no navegador."
    ),
    responses={
        **SIGAA_ERRORS,
        200: {"content": {"text/html": {"schema": {"type": "string"}}}},
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        422: {"description": "Comprovante indisponível no SIGAA."},
    },
)
async def get_receipt(
    connection: SigaaConnectionDep, db: DatabaseDep, response: Response
) -> Response:
    return printable(await enrollment_receipt_html(connection, db), response)
