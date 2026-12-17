from typing import Annotated

from fastapi import APIRouter, Query

from api import academic_calendar
from api.errors import SIGAA_ERRORS
from api.modules.wrapped.service import WrappedProgress, WrappedServiceDep
from api.modules.wrapped.summary import Wrapped

router = APIRouter()

Year = Annotated[
    int | None,
    Query(ge=2000, le=2100, description="Ano da retrospectiva; o atual, se omitido."),
]


@router.get(
    "/progress",
    response_model=WrappedProgress,
    summary="Progresso da retrospectiva",
    description="Quantas turmas do ano já estão no cache; agenda o sync das que faltam. Só na sessão web.",
    responses=SIGAA_ERRORS,
)
async def get_wrapped_progress(
    service: WrappedServiceDep, year: Year = None
) -> WrappedProgress:
    return await service.get_progress(year or academic_calendar.today().year)


@router.get(
    "",
    response_model=Wrapped,
    summary="Retrospectiva do ano",
    description="Matérias, presença, professores, colegas, posts e menções das turmas cursadas no ano. Só na sessão web.",
    responses={**SIGAA_ERRORS, 503: {"description": "Cache em atualização."}},
)
async def get_wrapped(
    service: WrappedServiceDep,
    year: Year = None,
) -> Wrapped:
    return await service.get_wrapped(year or academic_calendar.today().year)
