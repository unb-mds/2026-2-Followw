from collections.abc import Collection, Mapping
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    exists,
    func,
    literal,
    literal_column,
    select,
    true,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import CurriculumEquivalence, Requirements, Subject
from api.schemas import normalize


def merge_equivalences(
    general: Requirements | None, specific: Requirements | None
) -> Requirements | None:
    """Combina equivalências gerais e específicas do currículo sem duplicar grupos."""
    if not specific:
        return general
    if not general:
        return [list(group) for group in specific]
    merged: list[list[str]] = []
    seen: set[frozenset[str]] = set()
    for group in (*general, *specific):
        key = frozenset(normalize(code) for code in group)
        if key not in seen:
            seen.add(key)
            merged.append(list(group))
    return merged


async def load_curriculum_equivalences(
    session: AsyncSession,
    curriculum_id: UUID | None,
    subject_codes: Collection[str],
) -> dict[str, Requirements]:
    """Carrega em lote as equivalências específicas de `curriculum_id` para `subject_codes`."""
    if curriculum_id is None or not subject_codes:
        return {}
    normalized = {normalize(code) for code in subject_codes}
    rows = await session.execute(
        select(
            CurriculumEquivalence.subject_code, CurriculumEquivalence.equivalences
        ).where(
            CurriculumEquivalence.curriculum_id == curriculum_id,
            CurriculumEquivalence.subject_code.in_(normalized),
        )
    )
    return {normalize(code): equivalences for code, equivalences in rows.all()}


def effective_equivalences(
    subject: Subject, specific: Mapping[str, Requirements]
) -> Requirements | None:
    return merge_equivalences(
        subject.equivalences, specific.get(normalize(subject.code))
    )


def specific_only_equivalences(
    subject: Subject, specific: Mapping[str, Requirements]
) -> Requirements | None:
    """Equivalências específicas que não repetem grupos já presentes nas gerais."""
    groups = specific.get(normalize(subject.code))
    if not groups:
        return None
    general_keys = {
        frozenset(normalize(code) for code in group)
        for group in subject.equivalences or []
    }
    unique: list[list[str]] = []
    seen = set(general_keys)
    for group in groups:
        key = frozenset(normalize(code) for code in group)
        if key not in seen:
            seen.add(key)
            unique.append(list(group))
    return unique or None


def curriculum_equivalent_codes_expr() -> ColumnElement[list[str]]:
    return func.jsonb_path_query_array(
        CurriculumEquivalence.equivalences, literal_column("'$[*][*]'"), type_=JSONB
    )


def matches_curriculum_equivalence(
    code: str, curriculum_id: UUID
) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    """Condições SQL: `Subject` tem `code` como equivalente específico, ou vice-versa."""
    codes_expr = curriculum_equivalent_codes_expr()
    direct = exists(
        select(1).where(
            CurriculumEquivalence.curriculum_id == curriculum_id,
            CurriculumEquivalence.subject_code == Subject.code,
            codes_expr.has_key(code),
        )
    )
    reverse = Subject.code.in_(
        select(func.jsonb_array_elements_text(codes_expr)).where(
            CurriculumEquivalence.curriculum_id == curriculum_id,
            CurriculumEquivalence.subject_code == code,
        )
    )
    return direct, reverse


async def curriculum_covered_codes(
    session: AsyncSession, curriculum_id: UUID | None, done: Collection[str]
) -> set[str]:
    """Matérias cobertas por equivalência específica de `curriculum_id` em uma consulta."""
    if curriculum_id is None or not done:
        return set()
    done_json = literal(sorted(done), JSONB)
    group = func.jsonb_array_elements(CurriculumEquivalence.equivalences).table_valued(
        "value"
    )
    covered = await session.scalars(
        select(CurriculumEquivalence.subject_code)
        .select_from(CurriculumEquivalence)
        .join(group, true())
        .where(
            CurriculumEquivalence.curriculum_id == curriculum_id,
            func.jsonb_array_length(group.c.value) > 0,
            group.c.value.op("<@")(done_json),
        )
        .distinct()
    )
    return set(covered)
