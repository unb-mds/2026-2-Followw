from collections.abc import Container, Iterable
from dataclasses import dataclass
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
    same_name_equivalents: list[str] = Field(
        default_factory=list,
        exclude_if=lambda codes: not codes,
        description="Outros códigos da consulta com mesmo nome e equivalência geral individual nos dois sentidos.",
    )


class SubjectRequirement(BaseModel):
    code: str
    subject: SubjectReference | None = None


type CatalogRequirements = list[list[SubjectRequirement]]
# Tipo da matéria na matriz do aluno; complementares contam como optativas.
type SubjectKind = Literal["mandatory", "optional", "free"]


def named_requirements(
    requirements: Requirements | None, refs: dict[str, SubjectReference]
) -> CatalogRequirements | None:
    if requirements is None:
        return None
    return [
        [SubjectRequirement(code=code, subject=refs.get(code)) for code in group]
        for group in requirements
    ]


def normalize(code: str) -> str:
    return code.strip().upper()


@dataclass
class RequirementOffers:
    recent: set[str]
    semester: set[str]


class DisplayedRequirements(BaseModel):
    """Pré-requisitos com oferta regular recente e demais grupos com oferta no semestre."""

    offered_prerequisites: CatalogRequirements | None = None
    offered_corequisites: CatalogRequirements | None = None
    offered_equivalences: CatalogRequirements | None = None
    offered_specific_equivalences: CatalogRequirements | None = None


def displayed_requirements(
    subject: Subject,
    refs: dict[str, SubjectReference],
    offers: RequirementOffers,
    *,
    equivalences: Requirements | None = None,
    specific_equivalences: Requirements | None = None,
) -> dict[str, CatalogRequirements | None]:
    offered = offers.semester
    resolved = subject.equivalences if equivalences is None else equivalences
    return {
        "offered_prerequisites": _requirements_within(
            subject.prerequisites, refs, offers.recent
        ),
        "offered_corequisites": _requirements_within(
            subject.corequisites, refs, offered
        ),
        "offered_equivalences": _requirements_within(resolved, refs, offered),
        "offered_specific_equivalences": _requirements_within(
            specific_equivalences, refs, offered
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
    requirements: Requirements | None,
    refs: dict[str, SubjectReference],
    codes: Container[str],
) -> CatalogRequirements | None:
    if requirements is None:
        return None
    return named_requirements(groups_within(requirements, codes), refs)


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
