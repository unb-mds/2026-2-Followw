from typing import Annotated

from fastapi import APIRouter, Query

from api.cache import NoStore
from api.modules.public_units.service import PublicUnitServiceDep
from api.schemas import UnitRef

router = APIRouter()


@router.get(
    "",
    response_model=list[UnitRef],
    summary="Listar unidades",
    description="Unidades acadêmicas cadastradas, em ordem alfabética.",
    dependencies=[NoStore],
)
async def list_units(
    service: PublicUnitServiceDep,
    q: Annotated[
        str | None,
        Query(
            pattern=r"^[^\x00-\x1f\x7f]*$",
            description="Termos da sigla ou do nome da unidade.",
        ),
    ] = None,
) -> list[UnitRef]:
    return await service.list(q)
