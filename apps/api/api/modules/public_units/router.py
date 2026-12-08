from typing import Annotated, Literal

from fastapi import APIRouter, Query

from api.cache import NoStore
from api.modules.public_classrooms.service import PublicClassroomServiceDep
from api.modules.public_professors.service import ProfessorServiceDep
from api.schemas import UnitRef

router = APIRouter()


@router.get(
    "",
    response_model=list[UnitRef],
    summary="Listar unidades",
    description="Com `type=classrooms` (padrão), consulta as unidades no SIGAA; com `type=professors`, lista os departamentos do catálogo local de docentes.",
    responses={502: {"description": "SIGAA indisponível ou resposta ilegível."}},
    dependencies=[NoStore],
)
async def list_units(
    service: PublicClassroomServiceDep,
    professors: ProfessorServiceDep,
    q: Annotated[
        str | None,
        Query(description="Trecho do nome da unidade."),
    ] = None,
    type: Annotated[
        Literal["classrooms", "professors"],
        Query(
            description="Origem da listagem: unidades do SIGAA (`classrooms`) ou departamentos do catálogo de docentes (`professors`)."
        ),
    ] = "classrooms",
) -> list[UnitRef]:
    if type == "professors":
        return await professors.units(q)
    return await service.list_units(q)
