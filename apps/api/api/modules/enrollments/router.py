from datetime import datetime
from typing import Annotated, Self

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from api.academic_calendar import now
from api.cache import NoStore
from api.downloads import attachment
from api.errors import SIGAA_ERRORS
from api.modules.enrollments.service import (
    download_enrollment_receipt_pdf,
    submit_summer_enrollment,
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
    number: Annotated[str, StringConstraints(min_length=1, max_length=10)]
    semester: Annotated[str, StringConstraints(pattern=r"^[0-9]{4}\.[0-9]$")]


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
        if any(item in self.removed for item in self.classrooms):
            raise ValueError("A mesma turma não pode ser solicitada e retirada.")
        subjects = {(item.code, item.semester) for item in self.classrooms}
        if len(subjects) != len(self.classrooms):
            raise ValueError("Envie só uma turma por matéria em cada semestre.")
        return self


class EnrollmentSubmission(BaseModel):
    submitted_at: datetime
    classrooms: list[EnrollmentClassroom]
    removed: list[EnrollmentClassroom]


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
        404: {"description": "Turma não encontrada na oferta de matrícula."},
        422: {"description": "Matrícula indisponível ou recusada pelo SIGAA."},
    },
)
async def request_enrollment(
    body: EnrollmentRequest, connection: SigaaConnectionDep
) -> EnrollmentSubmission:
    await submit_summer_enrollment(
        connection,
        classrooms=[
            (item.code, item.number, item.semester) for item in body.classrooms
        ],
        removed=[(item.code, item.number, item.semester) for item in body.removed],
        accept_terms=True if body.accept_terms is None else body.accept_terms,
    )
    return EnrollmentSubmission(
        submitted_at=now(), classrooms=body.classrooms, removed=body.removed
    )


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
