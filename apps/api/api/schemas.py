from collections.abc import Container, Iterable
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from api.db.base import POSTGRES_SMALLINT_MAX
from api.db.models import Course, Professor, Requirements, Subject, Unit

PositiveSmallInteger = Annotated[int, Field(gt=0, le=POSTGRES_SMALLINT_MAX)]

# Número dentro do limite vira o id; o resto é sigla ou nome, nunca só dígitos.
UnitFilter = Annotated[
    PositiveSmallInteger
    | Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"[^0-9]")],
    Field(union_mode="left_to_right"),
]

SearchText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=3,
        max_length=32,
        pattern=r"^[^\x00-\x1f\x7f]+$",
    ),
]


class UnitRef(BaseModel):
    """Unidade acadêmica: `id` do SIGAA e sigla em `code`."""

    model_config = ConfigDict(frozen=True, from_attributes=True)

    id: int
    code: str | None
    name: str


def unit_ref(unit: Unit | None) -> UnitRef | None:
    return UnitRef.model_validate(unit) if unit else None


class CourseRef(BaseModel):
    model_config = ConfigDict(frozen=True, from_attributes=True)

    id: int
    name: str
    shift: str | None


def course_ref(course: Course | None) -> CourseRef | None:
    return CourseRef.model_validate(course) if course else None


class UserSubject(BaseModel):
    """Matéria identificada pelo código."""

    model_config = ConfigDict(frozen=True)

    code: str
    name: str
    hours: int | None = None
    unit: UnitRef | None = None


class SubjectReference(BaseModel):
    code: str
    name: str


class SubjectRequirement(BaseModel):
    code: str
    subject: SubjectReference | None = None


type CatalogRequirements = list[list[SubjectRequirement]]
# Tipo da matéria na matriz do aluno; complementares contam como optativas.
type SubjectKind = Literal["mandatory", "optional", "free"]


def named_requirements(
    requirements: Requirements | None, names: dict[str, str]
) -> CatalogRequirements | None:
    if requirements is None:
        return None
    return [
        [
            SubjectRequirement(
                code=code,
                subject=SubjectReference(code=code, name=names[code])
                if code in names
                else None,
            )
            for code in group
        ]
        for group in requirements
    ]


def normalize(code: str) -> str:
    return code.strip().upper()


class DisplayedRequirements(BaseModel):
    """Só os grupos com turmas no semestre, usados no seletor de turmas."""

    offered_prerequisites: CatalogRequirements | None = None
    offered_corequisites: CatalogRequirements | None = None
    offered_equivalences: CatalogRequirements | None = None
    offered_specific_equivalences: CatalogRequirements | None = None


def displayed_requirements(
    subject: Subject,
    names: dict[str, str],
    offered: set[str],
    *,
    equivalences: Requirements | None = None,
    specific_equivalences: Requirements | None = None,
) -> dict[str, CatalogRequirements | None]:
    """Campos de `DisplayedRequirements`; `offered` normalizado."""
    resolved = subject.equivalences if equivalences is None else equivalences
    return {
        "offered_prerequisites": _requirements_within(
            subject.prerequisites, names, offered
        ),
        "offered_corequisites": _requirements_within(
            subject.corequisites, names, offered
        ),
        "offered_equivalences": _requirements_within(resolved, names, offered),
        "offered_specific_equivalences": _requirements_within(
            specific_equivalences, names, offered
        ),
    }


def groups_within(requirements: Requirements, codes: Container[str]) -> Requirements:
    """Grupos não vazios cujos códigos estão todos em `codes` (normalizados)."""
    return [
        group
        for group in requirements
        if group and all(normalize(code) in codes for code in group)
    ]


def _requirements_within(
    requirements: Requirements | None, names: dict[str, str], codes: Container[str]
) -> CatalogRequirements | None:
    if requirements is None:
        return None
    return named_requirements(groups_within(requirements, codes), names)


def requirement_codes(
    subjects: Iterable[Subject],
    extra: Iterable[Requirements | None] = (),
) -> set[str]:
    base = {
        code
        for subject in subjects
        for requirements in (
            subject.prerequisites,
            subject.corequisites,
            subject.equivalences,
        )
        for group in requirements or []
        for code in group
    }
    return base | {
        code for requirements in extra for group in requirements or [] for code in group
    }


class ProfessorRef(BaseModel):
    """Docente da turma; `siape` nulo fora do catálogo."""

    model_config = ConfigDict(frozen=True, from_attributes=True)

    siape: str | None
    name: str
    photo: str | None
    email: str | None


def professor_refs(professors: list[Professor]) -> tuple[ProfessorRef, ...]:
    return tuple(ProfessorRef.model_validate(professor) for professor in professors)


class ClassroomOffer(BaseModel):
    """Docentes e vagas da última coleta."""

    professors: tuple[ProfessorRef, ...] = ()
    vacancies: int | None = Field(
        default=None,
        description="Vagas na última coleta, sem atualização em tempo real.",
    )
    occupied: int | None = Field(
        default=None,
        description="Ocupação na última coleta, sem atualização em tempo real.",
    )
