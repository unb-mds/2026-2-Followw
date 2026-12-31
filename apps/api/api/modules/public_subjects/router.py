from typing import Annotated

from fastapi import APIRouter, Query, Response

from api.cache import no_store
from api.modules.oauth.scopes import Scope, oauth
from api.modules.public_classrooms.code import ClassroomCode
from api.modules.public_subjects.filters import SubjectFilters
from api.modules.public_subjects.service import PublicSubjectServiceDep, SubjectPage
from api.modules.public_subjects.statistics import (
    SubjectStatistics,
    SubjectStatisticsServiceDep,
)
from api.sigaa import SigaaConnectionDep
from api.sync import OptionalSyncDep

router = APIRouter()


@router.get(
    "/{code}/statistics",
    openapi_extra=oauth(Scope.CLASSROOMS),
    response_model=SubjectStatistics,
    summary="Consultar estatísticas anteriores da matéria",
    description="Médias simples por turma de semestres anteriores com o mesmo conjunto de docentes. A cobertura depende dos dados coletados. Exige login.",
    responses={401: {"description": "Sem sessão."}},
)
async def subject_statistics(
    code: ClassroomCode,
    service: SubjectStatisticsServiceDep,
    _: SigaaConnectionDep,
    response: Response,
    semester: Annotated[str, Query(pattern=r"^[0-9]{4}\.[0-9]$")],
    number: Annotated[str, Query(min_length=1, max_length=32)],
) -> SubjectStatistics:
    result = await service.get(code, semester, number)
    no_store(response)
    return result


@router.get(
    "",
    response_model=SubjectPage,
    summary="Buscar matérias com suas turmas",
    description="Página de matérias e ofertas do catálogo do Followw.",
    responses={
        401: {"description": "Sem sessão ao pedir as recomendadas."},
        404: {
            "description": "Matriz curricular não encontrada ao filtrar pelo tipo de matéria."
        },
        409: {
            "description": "Matrículas em processamento no SIGAA ao consultar as recomendações."
        },
        422: {
            "description": "Filtros inválidos ou dados insuficientes para recomendar matérias."
        },
        502: {"description": "SIGAA indisponível ao consultar o histórico."},
        503: {"description": "Histórico em atualização."},
    },
)
async def search_subjects(
    service: PublicSubjectServiceDep,
    sync: OptionalSyncDep,
    response: Response,
    filters: Annotated[SubjectFilters, Query()],
) -> SubjectPage:
    subjects = await service.search(filters, sync)
    no_store(response)
    return subjects
