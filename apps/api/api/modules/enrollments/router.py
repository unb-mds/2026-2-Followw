import asyncio
from datetime import datetime
from typing import Annotated, Self

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from api.academic_calendar import now
from api.cache import NoStore
from api.downloads import attachment
from api.errors import SIGAA_ERRORS
from api.modules.enrollments.receipt import sample_receipt
from api.sigaa import SigaaConnectionDep

router = APIRouter(dependencies=[NoStore])

MAX_CLASSROOMS = 20
# Simula a demora do SIGAA; sai junto com o envio simulado.
MOCK_DELAY_SECONDS = 3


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


# TODO: enviar ao SIGAA; por enquanto só valida e responde sucesso.
@router.post(
    "",
    status_code=201,
    summary="Solicitar ou atualizar a matrícula em turmas",
    description=(
        "Em desenvolvimento: valida as turmas e responde sucesso, sem registrar a "
        "solicitação no SIGAA."
    ),
    responses=SIGAA_ERRORS,
)
async def request_enrollment(
    body: EnrollmentRequest, _: SigaaConnectionDep
) -> EnrollmentSubmission:
    await asyncio.sleep(MOCK_DELAY_SECONDS)
    return EnrollmentSubmission(
        submitted_at=now(), classrooms=body.classrooms, removed=body.removed
    )


# TODO: baixar o comprovante do SIGAA.
@router.post(
    "/receipt",
    response_class=Response,
    summary="Baixar o comprovante da solicitação de matrícula em PDF",
    description="Em desenvolvimento: devolve um PDF de exemplo, sem valor de comprovante.",
    responses={
        **SIGAA_ERRORS,
        200: {
            "content": {
                "application/pdf": {"schema": {"type": "string", "format": "binary"}}
            }
        },
    },
)
async def get_receipt(_: SigaaConnectionDep, response: Response) -> Response:
    return attachment(
        sample_receipt(), "comprovante-matricula.pdf", "application/pdf", response
    )
