from fastapi import APIRouter
from pydantic import BaseModel

from api.errors import PROCESSING_ERRORS, SIGAA_ERRORS
from api.modules.badges.service import OwnedBadge
from api.modules.wrapped.service import WrappedProgress, WrappedServiceDep
from api.modules.wrapped.summary import Wrapped
from api.modules.wrapped.warmup import WRAPPED_YEAR

router = APIRouter()


@router.get(
    "/progress",
    response_model=WrappedProgress,
    summary="Progresso da retrospectiva",
    description=f"Quantas turmas de {WRAPPED_YEAR} já estão no cache e se as menções já foram sincronizadas; agenda o que falta. Só na sessão web.",
    responses=PROCESSING_ERRORS,
)
async def get_wrapped_progress(service: WrappedServiceDep) -> WrappedProgress:
    return await service.get_progress(WRAPPED_YEAR)


@router.get(
    "",
    response_model=Wrapped,
    summary="Retrospectiva do ano",
    description=f"Matérias, presença, professores, colegas e menções das turmas cursadas em {WRAPPED_YEAR}. Só na sessão web.",
    responses={
        **PROCESSING_ERRORS,
        504: {"description": "Cache incompleto com `Cache-Control: only-if-cached`."},
    },
)
async def get_wrapped(service: WrappedServiceDep) -> Wrapped:
    return await service.get_wrapped(WRAPPED_YEAR)


class BadgeClaim(BaseModel):
    badge: str


@router.post(
    "/badge",
    status_code=201,
    response_model=OwnedBadge,
    summary="Resgatar o emblema do Wrapped",
    description=(
        f"Resgata um dos emblemas das personalidades desbloqueadas no Wrapped {WRAPPED_YEAR}. "
        "O resgate é único e não pode ser trocado. Só na sessão web."
    ),
    responses={
        **SIGAA_ERRORS,
        409: {
            "description": "O emblema deste Wrapped já foi resgatado ou as matrículas estão em processamento no SIGAA."
        },
        422: {"description": "Emblema fora das personalidades desbloqueadas."},
    },
)
async def claim_wrapped_badge(
    body: BadgeClaim, service: WrappedServiceDep
) -> OwnedBadge:
    return await service.claim_badge(WRAPPED_YEAR, body.badge)
