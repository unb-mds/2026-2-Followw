from typing import Annotated

from fastapi import APIRouter, Path, Query

from api.cache import NoStore
from api.modules.public_courses.service import (
    COURSES_PAGE_SIZE,
    CourseCurriculum,
    CoursePage,
    CurriculumOption,
    PublicCourse,
    PublicCourseServiceDep,
)
from api.schemas import PositiveSmallInteger, SearchText, UnitFilter

router = APIRouter()
CourseId = Annotated[PositiveSmallInteger, Path(description="ID do curso no Followw.")]


@router.get(
    "",
    response_model=CoursePage,
    summary="Buscar cursos cadastrados",
    description="Resultados paginados, em ordem alfabética.",
    responses={422: {"description": "Filtro inválido ou unidade inexistente."}},
    dependencies=[NoStore],
)
async def list_courses(
    service: PublicCourseServiceDep,
    q: Annotated[
        SearchText | None,
        Query(description="Termos do nome ou da trilha do curso."),
    ] = None,
    unit: Annotated[
        UnitFilter | None,
        Query(description="ID ou sigla da unidade."),
    ] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = COURSES_PAGE_SIZE,
) -> CoursePage:
    return await service.list_courses(q, unit, page, page_size)


@router.get(
    "/{course_id}",
    response_model=PublicCourse,
    summary="Consultar curso cadastrado",
    responses={404: {"description": "Curso inexistente."}},
    dependencies=[NoStore],
)
async def get_course(
    service: PublicCourseServiceDep,
    course_id: CourseId,
) -> PublicCourse:
    return await service.get_course(course_id)


@router.get(
    "/{course_id}/curricula",
    summary="Listar matrizes do curso para seleção manual",
    responses={404: {"description": "Curso inexistente ou sem matrizes."}},
    dependencies=[NoStore],
)
async def list_curricula(
    service: PublicCourseServiceDep, course_id: CourseId
) -> list[CurriculumOption]:
    return await service.list_curricula(course_id)


@router.get(
    "/{course_id}/curriculum",
    response_model=CourseCurriculum,
    summary="Consultar currículo do curso",
    description="Matérias agrupadas por período, com optativas no período 0 e complementares em lista própria.",
    responses={
        404: {
            "description": "Curso inexistente, sem currículos ou sem a matriz solicitada."
        },
    },
    dependencies=[NoStore],
)
async def get_curriculum(
    service: PublicCourseServiceDep,
    course_id: CourseId,
    entry_semester: Annotated[
        str,
        Query(
            pattern=r"^[0-9]{4}\.[0-9]$",
            description="Semestre de ingresso.",
        ),
    ],
    curriculum_sigaa_id: Annotated[
        int | None,
        Query(
            gt=0,
            description="ID de uma das matrizes do curso no SIGAA.",
        ),
    ] = None,
    latest_active: Annotated[
        bool,
        Query(
            description="Sem ID explícito, prioriza a matriz ativa mais recente do turno, mesmo com vigência futura. Sem ativa, usa o ingresso."
        ),
    ] = False,
) -> CourseCurriculum:
    return await service.get_curriculum(
        course_id, entry_semester, curriculum_sigaa_id, latest_active
    )
