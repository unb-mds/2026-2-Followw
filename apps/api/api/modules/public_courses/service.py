import re
from collections.abc import Iterable
from typing import Annotated, Literal, Protocol

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from api.academic_calendar import parse_semester
from api.db.main import DatabaseDep
from api.db.models import Course, Curriculum, Requirements, Subject
from api.db.units import find_unit_id
from api.equivalences import effective_equivalences, load_curriculum_equivalences
from api.logger import log_result
from api.modules.me.subjects_repository import Equivalence, mandatory_splits
from api.modules.public_courses.repository import (
    PublicCourseRepository,
)
from api.modules.public_subjects.repository import SubjectCatalogRepository
from api.schemas import (
    CatalogRequirements,
    DisplayedRequirements,
    RequirementOffers,
    SubjectReference,
    UnitRef,
    displayed_requirements,
    named_requirements,
    normalize,
    requirement_codes,
    unit_ref,
)

_REVISION_RE = re.compile(r"/(-?\d+)$")
_SHIFTS = {"DIURNO": "D", "NOTURNO": "N"}
_SHIFT_NAMES = {code: name for name, code in _SHIFTS.items()}

COURSES_PAGE_SIZE = 25


class PublicCourse(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: int
    sigaa_id: int | None
    name: str
    shift: str | None
    unit: UnitRef
    degree: str | None


class CourseResult(PublicCourse):
    track: str | None = Field(default=None, exclude_if=lambda value: value is None)
    matrix: int | None = Field(default=None, exclude_if=lambda value: value is None)


class CoursePage(BaseModel):
    items: list[CourseResult]
    total: int
    page: int
    page_size: int


class CurriculumOption(BaseModel):
    model_config = ConfigDict(frozen=True, from_attributes=True)

    sigaa_id: int
    code: str
    valid_from: str
    matrix: str
    shift: Literal["D", "N"] | None
    active: bool = True
    track: str | None = Field(default=None, exclude_if=lambda value: value is None)


class CurriculumSubject(DisplayedRequirements):
    model_config = ConfigDict(frozen=True)

    code: str
    name: str | None = None
    hours: int | None = None
    unit: UnitRef | None = None
    prerequisites: CatalogRequirements | None = None
    corequisites: CatalogRequirements | None = None
    equivalences: CatalogRequirements | None = None
    specific_equivalences: CatalogRequirements | None = None


class CurriculumPeriod(BaseModel):
    model_config = ConfigDict(frozen=True)

    period: int
    subjects: list[CurriculumSubject]


class CourseCurriculum(CurriculumOption):
    total_workload: int | None
    required_workload: int | None
    optional_min_workload: int | None
    complementary_min_workload: int | None
    elective_max_workload: int | None
    course_id: int
    degree: str | None
    modality: str | None
    entry_semester: str
    periods: list[CurriculumPeriod]
    complementary: list[CurriculumSubject]
    equivalence_splits: dict[str, list[str]] = Field(
        default_factory=dict, exclude_if=lambda value: not value
    )
    alternatives: list[CurriculumOption] = Field(default_factory=list)


class PublicCourseService:
    def __init__(self, db: DatabaseDep) -> None:
        self._db = db

    async def list_courses(
        self,
        q: str | None,
        unit: int | str | None,
        page: int,
        page_size: int,
    ) -> CoursePage:
        return await self._db.read(
            lambda session: _list_courses(session, q, unit, page, page_size)
        )

    async def get_course(self, course_id: int) -> PublicCourse:
        return await self._db.read(lambda session: _get_course(session, course_id))

    async def list_curricula(self, course_id: int) -> list[CurriculumOption]:
        curricula = await self._db.read(lambda session: _curricula(session, course_id))
        return [_curriculum_option(item) for item in curricula]

    async def get_curriculum(
        self,
        course_id: int,
        entry_semester: str,
        curriculum_sigaa_id: int | None = None,
        latest_active: bool = False,
    ) -> CourseCurriculum:
        return await self._db.read(
            lambda session: _load(
                session, course_id, entry_semester, curriculum_sigaa_id, latest_active
            )
        )


async def _list_courses(
    session: AsyncSession,
    q: str | None,
    unit: int | str | None,
    page: int,
    page_size: int,
) -> CoursePage:
    unit_id = await find_unit_id(session, unit)
    repository = PublicCourseRepository(session)
    courses, total = await repository.list_courses(q, unit_id, page, page_size)
    return CoursePage(
        items=[
            CourseResult(
                **(
                    _course(course).model_dump()
                    | {"shift": _SHIFT_NAMES.get(shift, course.shift)}
                ),
                track=track,
                matrix=matrix,
            )
            for course, track, matrix, shift in courses
        ],
        total=total,
        page=page,
        page_size=page_size,
    )


async def _get_course(session: AsyncSession, course_id: int) -> PublicCourse:
    repository = PublicCourseRepository(session)
    course = await repository.get_course(course_id)
    if course is None:
        raise HTTPException(404, "Curso não encontrado.")
    return _course(course)


def _course(course: Course) -> PublicCourse:
    return PublicCourse(
        id=course.id,
        sigaa_id=course.sigaa_id,
        name=course.name,
        shift=course.shift,
        unit=UnitRef.model_validate(course.unit),
        degree=course.degree,
    )


async def _curricula(
    session: AsyncSession, course_id: int, entry_semester: str | None = None
) -> list[Curriculum]:
    curricula = await PublicCourseRepository(session).list_curricula(course_id)
    if not curricula:
        log_result(
            reason="no_curricula", course_id=course_id, entry_semester=entry_semester
        )
        raise HTTPException(404, "Curso sem currículos cadastrados.")
    return curricula


async def _load(
    session: AsyncSession,
    course_id: int,
    entry_semester: str,
    curriculum_sigaa_id: int | None,
    latest_active: bool,
) -> CourseCurriculum:
    repository = PublicCourseRepository(session)
    course = await repository.get_course(course_id)
    if course is None:
        log_result(
            reason="course_not_found",
            course_id=course_id,
            entry_semester=entry_semester,
        )
        raise HTTPException(404, "Curso não encontrado.")
    curricula = await _curricula(session, course_id, entry_semester)
    selected = (
        _select(curricula, curriculum_sigaa_id)
        if curriculum_sigaa_id is not None
        else select_curriculum(
            curricula, entry_semester, course.shift, latest_active=latest_active
        )
    )
    if selected is None:
        if curriculum_sigaa_id is not None:
            log_result(
                reason="curriculum_not_in_course",
                course_id=course_id,
                entry_semester=entry_semester,
                curriculum_sigaa_id=curriculum_sigaa_id,
            )
            raise HTTPException(404, "Matriz não disponível para o curso informado.")
        log_result(
            reason="no_matching_curriculum",
            course_id=course_id,
            entry_semester=entry_semester,
        )
        raise HTTPException(404, "Curso sem currículos cadastrados.")
    components = await repository.list_components(selected.id)
    catalog = SubjectCatalogRepository(session)
    specific = await load_curriculum_equivalences(
        session, selected.id, {component.subject_code for component, _ in components}
    )
    codes = requirement_codes(
        (subject for _, subject in components if subject), specific.values()
    )
    refs = await catalog.subject_references(codes)
    offers = await catalog.requirement_offers(codes, None)
    periods: dict[int, list[CurriculumSubject]] = {0: []}
    complementary = []
    for component, subject in components:
        item = _subject(component.subject_code, subject, refs, offers, specific)
        if component.kind == "complementary":
            complementary.append(item)
        else:
            periods.setdefault(component.period, []).append(item)
    required = {c.subject_code for c, _ in components if c.kind == "required"}
    rules = {
        c.subject_code: Equivalence(s.hours, [set(group) for group in groups])
        for c, s in components
        if c.kind == "required"
        and s
        and s.hours
        and (groups := effective_equivalences(s, specific))
    }
    return CourseCurriculum(
        equivalence_splits=await mandatory_splits(
            session, selected.id, required, rules
        ),
        **_curriculum_option(selected).model_dump(),
        total_workload=selected.total_workload,
        required_workload=selected.mandatory_hours,
        optional_min_workload=selected.optional_min_workload,
        complementary_min_workload=selected.complementary_min_workload,
        elective_max_workload=selected.elective_max_workload,
        course_id=course_id,
        degree=course.degree,
        modality=course.modality,
        entry_semester=entry_semester,
        periods=[
            CurriculumPeriod(period=period, subjects=items)
            for period, items in sorted(periods.items())
        ],
        complementary=complementary,
        alternatives=[_curriculum_option(item) for item in curricula],
    )


def _curriculum_option(item: Curriculum) -> CurriculumOption:
    return CurriculumOption.model_validate(item)


def _select(options: list[Curriculum], wanted: int) -> Curriculum | None:
    for item in options:
        if item.sigaa_id == wanted:
            return item
    return None


class Versioned(Protocol):
    sigaa_id: int
    code: str
    valid_from: str
    shift: str | None
    active: bool


def by_shift[T: Versioned](curricula: Iterable[T], shift: str | None) -> list[T]:
    """As matrizes do turno do curso, ou as sem turno quando não há nenhuma."""
    curricula = list(curricula)
    shift = _SHIFTS.get(shift, shift) if shift else None
    if not shift:
        return curricula
    return [c for c in curricula if c.shift == shift] or [
        c for c in curricula if c.shift is None
    ]


def select_curriculum[T: Versioned](
    curricula: Iterable[T],
    entry_semester: str,
    shift: str | None,
    *,
    latest_active: bool = False,
) -> T | None:
    """O catálogo prioriza a ativa mais recente. Consultas históricas respeitam o ingresso."""
    dated = [
        (term, c)
        for c in by_shift(curricula, shift)
        if (term := parse_semester(c.valid_from))
    ]
    if not dated:
        return None
    entry = parse_semester(entry_semester)
    eligible = (
        (term, c)
        for term, c in dated
        if (latest_active and c.active) or (entry is not None and term <= entry)
    )
    best = max(
        eligible,
        key=lambda item: (item[1].active, item[0], revision(item[1])),
        default=None,
    )
    if best:
        return best[1]
    oldest = min(term for term, _ in dated)
    return max(
        (c for term, c in dated if term == oldest),
        key=lambda c: (c.active, revision(c)),
    )


def revision(item: Versioned) -> tuple[int, int]:
    # O sufixo do código é a revisão da matriz (ex.: 2680/4).
    match = _REVISION_RE.search(item.code)
    return (int(match[1]) if match else 0, item.sigaa_id)


def _subject(
    code: str,
    subject: Subject | None,
    refs: dict[str, SubjectReference],
    offers: RequirementOffers,
    specific: dict[str, Requirements],
) -> CurriculumSubject:
    if subject is None:
        return CurriculumSubject(code=code)
    specific_groups = specific.get(normalize(subject.code))
    return CurriculumSubject(
        code=code,
        name=subject.name,
        hours=subject.hours,
        unit=unit_ref(subject.unit),
        prerequisites=named_requirements(subject.prerequisites, refs),
        corequisites=named_requirements(subject.corequisites, refs),
        equivalences=named_requirements(subject.equivalences, refs),
        specific_equivalences=named_requirements(specific_groups, refs),
        **displayed_requirements(subject, refs, offers),
    )


PublicCourseServiceDep = Annotated[PublicCourseService, Depends()]
