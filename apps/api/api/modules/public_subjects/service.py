from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.main import DatabaseDep
from api.db.models import Subject
from api.db.units import find_unit_id
from api.equivalences import load_curriculum_equivalences
from api.modules.me.profile import student_curriculum
from api.modules.me.repository import UserRepository
from api.modules.public_subjects.filters import SubjectFilters
from api.modules.public_subjects.repository import (
    SUBJECTS_PAGE_SIZE,
    UNRANKED_SUBJECT_PRIORITY,
    SubjectCatalogRepository,
    SubjectCriteria,
)
from api.modules.public_subjects.schedule_search import (
    ScheduleSearch,
    parse_schedule_code,
)
from api.modules.recommendations.ranking import (
    Component,
    ReasonCode,
    subject_kind,
)
from api.modules.recommendations.repository import RecommendationRepository
from api.modules.recommendations.service import Ranking, RecommendationService
from api.schemas import (
    CatalogRequirements,
    ClassroomOffer,
    DisplayedRequirements,
    SubjectKind,
    SubjectReference,
    UserSubject,
    displayed_requirements,
    named_requirements,
    normalize,
    requirement_codes,
    unit_ref,
)
from api.sync import Sync

_CURRICULUM_PRIORITY = {"mandatory": 0, "optional": 1}


class SubjectClassroom(ClassroomOffer):
    model_config = ConfigDict(frozen=True, from_attributes=True)

    sigaa_id: int | None = None
    number: str
    semester: str
    schedule: str | None = None
    room: str | None = None


class SubjectReason(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: ReasonCode
    # Quantidade medida nos critérios acumulativos: semestres, matérias ou horas.
    value: int | None = None


class SubjectRecommendation(BaseModel):
    """Motivos da posição no ranking, do mais ao menos relevante."""

    reasons: list[SubjectReason]


class CatalogSubject(UserSubject, DisplayedRequirements):
    """O componente com as turmas do semestre consultado e os requisitos."""

    # OU de Es: `[["A", "B"], ["C"]]` é `(A E B) OU C`; nulo quando desconhecido.
    prerequisites: CatalogRequirements | None = None
    corequisites: CatalogRequirements | None = None
    equivalences: CatalogRequirements | None = None
    specific_equivalences: CatalogRequirements | None = None
    classrooms: list[SubjectClassroom]
    # Tipo na matriz estimada de quem está logado; nulo sem login ou sem matriz.
    kind: SubjectKind | None = None
    unlocks: list[SubjectReference] = Field(default_factory=list)
    curriculum_period: int | None = None
    recommendation: SubjectRecommendation | None = None


class SubjectPage(BaseModel):
    items: list[CatalogSubject]
    total: int
    page: int
    page_size: int = SUBJECTS_PAGE_SIZE


class PublicSubjectService:
    def __init__(self, db: DatabaseDep) -> None:
        self._db = db

    async def search(
        self, filters: SubjectFilters, sync: Sync | None = None
    ) -> SubjectPage:
        registration = sync.registration if sync else None
        ranking = await _ranking(filters, sync)
        return await self._db.read(
            lambda session: _search(session, filters, registration, ranking)
        )


async def _ranking(filters: SubjectFilters, sync: Sync | None) -> Ranking | None:
    if not filters.recommended:
        return None
    if sync is None:
        raise HTTPException(401, "Not authenticated")
    return await RecommendationService(sync).ranking(filters.semester)


async def _search(
    session: AsyncSession,
    filters: SubjectFilters,
    registration: str | None,
    ranking: Ranking | None,
) -> SubjectPage:
    repository = SubjectCatalogRepository(session)
    students = RecommendationRepository(session)
    user = None
    curriculum = None
    curriculum_id = None
    if ranking:
        curriculum = ranking.curriculum
        curriculum_id = ranking.curriculum_id
    elif registration:
        user = await UserRepository(session).get_by_registration(registration)
        if user and (matrix := await student_curriculum(session, user)):
            curriculum_id = matrix.id
            curriculum = await students.components(curriculum_id)
    semester = (
        filters.semester
        or (ranking and ranking.semester)
        or await repository.latest_semester()
    )
    q, schedules = _text_and_schedules(filters)
    codes, excluded = _kind_scope(curriculum, filters.kind)
    order = (
        {item.code: index for index, item in enumerate(ranking.items)}
        if ranking
        else None
    )
    if order is not None:
        codes = order.keys() if codes is None else codes & order.keys()
    criteria = SubjectCriteria(
        semester=semester,
        q=q,
        code=filters.code,
        codes=codes,
        excluded_codes=excluded,
        unit_id=await find_unit_id(session, filters.unit),
        hours=filters.hours or (),
        schedules=schedules,
        offered=filters.offered or order is not None,
        available=filters.available,
        # O ranking já cuida dos requisitos.
        done=await students.done(user.id, semester)
        if filters.available and user
        else None,
        priority=order if order is not None else _curriculum_priority(curriculum),
        curriculum_id=curriculum_id,
    )
    subjects, total = await repository.page_subjects(criteria, filters.page)
    items = await catalog_subjects(
        session,
        curriculum,
        subjects,
        semester,
        curriculum_id=curriculum_id,
    )
    if ranking and order is not None:
        items = [
            item.model_copy(
                update={
                    "recommendation": SubjectRecommendation.model_validate(
                        ranking.items[order[normalize(item.code)]],
                        from_attributes=True,
                    )
                }
            )
            for item in items
        ]
    return SubjectPage(
        items=items,
        total=total,
        page=filters.page,
    )


def _text_and_schedules(
    filters: SubjectFilters,
) -> tuple[str | None, list[ScheduleSearch]]:
    """Um código de horário do SIGAA em `q` vira busca por horário."""
    schedules: list[ScheduleSearch] = []
    if schedule := filters.schedule():
        schedules.append(schedule)
    if filters.q is not None and (code := parse_schedule_code(filters.q)):
        return None, [*schedules, code]
    return filters.q, schedules


def _kind_scope(
    curriculum: dict[str, Component] | None, kinds: list[SubjectKind] | None
) -> tuple[set[str] | None, set[str]]:
    """Os códigos a incluir e a excluir; eletivas são as matérias fora da matriz."""
    if not kinds:
        return None, set()
    if curriculum is None:
        raise HTTPException(404, "Matriz curricular do aluno não encontrada.")
    selected = {code for code in curriculum if subject_kind(curriculum, code) in kinds}
    if "free" in kinds:
        return None, curriculum.keys() - selected
    return selected, set()


def _curriculum_priority(
    curriculum: dict[str, Component] | None,
) -> dict[str, int] | None:
    """Obrigatórias, depois optativas e por fim as demais."""
    if not curriculum:
        return None
    return {
        code: _CURRICULUM_PRIORITY.get(
            subject_kind(curriculum, code), UNRANKED_SUBJECT_PRIORITY
        )
        for code in curriculum
    }


async def catalog_subjects(
    session: AsyncSession,
    curriculum: dict[str, Component] | None,
    subjects: list[Subject],
    semester: str | None,
    *,
    curriculum_id: UUID | None = None,
) -> list[CatalogSubject]:
    repository = SubjectCatalogRepository(session)
    unlocks = await repository.unlocked_subjects({subject.code for subject in subjects})
    specific = await load_curriculum_equivalences(
        session, curriculum_id, {subject.code for subject in subjects}
    )
    codes = requirement_codes(subjects, specific.values())
    refs = await repository.subject_references(
        codes | {code for items in unlocks.values() for code in items}
    )
    offers = await repository.requirement_offers(codes, semester)
    return [
        CatalogSubject(
            code=subject.code,
            name=subject.name,
            hours=subject.hours,
            unit=unit_ref(subject.unit),
            prerequisites=named_requirements(subject.prerequisites, refs),
            corequisites=named_requirements(subject.corequisites, refs),
            equivalences=named_requirements(subject.equivalences, refs),
            specific_equivalences=named_requirements(
                (specific_groups := specific.get(normalize(subject.code))), refs
            ),
            **displayed_requirements(
                subject, refs, offers, specific_equivalences=specific_groups
            ),
            classrooms=[
                SubjectClassroom.model_validate(classroom)
                for classroom in sorted(subject.classrooms, key=lambda c: c.number)
            ],
            unlocks=[
                refs[code] for code in unlocks.get(subject.code, []) if code in refs
            ],
            curriculum_period=component.period
            if curriculum is not None
            and (component := curriculum.get(normalize(subject.code))) is not None
            and component.period is not None
            and component.period > 0
            else None,
            kind=subject_kind(curriculum, subject.code)
            if curriculum is not None
            else None,
        )
        for subject in subjects
    ]


PublicSubjectServiceDep = Annotated[PublicSubjectService, Depends()]
