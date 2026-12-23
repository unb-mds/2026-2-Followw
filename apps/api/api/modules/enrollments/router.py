from datetime import datetime
from typing import Annotated, Self

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sigaa_client import SummerEnrollmentReceiptClassroom

from api.academic_calendar import now
from api.cache import NoStore
from api.downloads import attachment
from api.errors import SIGAA_ERRORS
from api.modules.enrollments.service import (
    download_enrollment_receipt_pdf,
    submit_summer_enrollment,
    summer_receipt,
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
            raise ValueError("Envie até 20 operações por vez.")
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
    body: EnrollmentRequest, connection: SigaaConnectionDep, response: Response
) -> EnrollmentSubmission:
    confirmed, error = await submit_summer_enrollment(
        connection,
        classrooms=[item.key for item in body.classrooms],
        removed=[item.key for item in body.removed],
        accept_terms=body.accept_terms is not False,
    )
    if error:
        response.status_code = 200
    return EnrollmentSubmission(
        submitted_at=now(),
        classrooms=body.classrooms[: max(0, confirmed - len(body.removed))],
        removed=body.removed[:confirmed],
        partial_error=error,
    )


class SummerReceipt(BaseModel):
    semester: str
    classrooms: tuple[SummerEnrollmentReceiptClassroom, ...]


@router.get(
    "/summer",
    summary="Consultar as solicitações e os resultados de matrícula de férias",
    responses={
        **SIGAA_ERRORS,
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        422: {
            "description": "Comprovante de matrícula de férias indisponível no SIGAA."
        },
    },
)
async def get_summer_receipt(connection: SigaaConnectionDep) -> SummerReceipt:
    receipt = await summer_receipt(connection)
    return SummerReceipt(semester=receipt.semester, classrooms=receipt.classrooms)


@router.post(
    "/receipt",
    response_class=Response,
    summary="Baixar o comprovante da solicitação de matrícula em PDF",
    description=(
        "Consulta o comprovante real de matrícula no SIGAA (férias ou regular) e "
        "devolve o documento em PDF."
    ),
    responses={
        **SIGAA_ERRORS,
        200: {
            "content": {
                "application/pdf": {"schema": {"type": "string", "format": "binary"}}
            }
        },
        403: {"description": "Operações de matrícula não são permitidas via OAuth."},
        422: {"description": "Comprovante indisponível no SIGAA."},
    },
)
async def get_receipt(connection: SigaaConnectionDep, response: Response) -> Response:
    pdf = await download_enrollment_receipt_pdf(connection)
    return attachment(pdf, "comprovante-matricula.pdf", "application/pdf", response)
