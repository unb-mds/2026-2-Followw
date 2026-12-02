from collections import defaultdict
from collections.abc import Collection

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Course
from api.db.units import unit_ids

DEFAULT_SHIFT = "DIURNO"
# Sem o dado do perfil (turmas só trazem nome e unidade), o curso criado assume estes.
DEFAULT_DEGREE = "Bacharelado"
DEFAULT_MODALITY = "Presencial"


async def course_ids(
    session: AsyncSession,
    pairs: Collection[tuple[str | None, str | None]],
    shift: str | None = None,
    degree: str | None = None,
) -> dict[tuple[str, str], int]:
    """Os ids dos cursos por (nome, código da unidade); o `shift` desempata.

    Os que faltam são criados com `shift` e `degree` do perfil, ou os padrões.
    """
    wanted = {(name, unit) for name, unit in pairs if name and unit}
    units = await unit_ids(session, {unit for _, unit in wanted})
    keys = {(name, units[unit]): (name, unit) for name, unit in wanted if unit in units}
    if not keys:
        return {}

    found: dict[tuple[str, int], list[Course]] = defaultdict(list)
    for course in await session.scalars(
        select(Course)
        .where(
            Course.unit_id.in_({unit_id for _, unit_id in keys}),
            Course.name.in_({name for name, _ in keys}),
        )
        .order_by(Course.id)
    ):
        found[(course.name, course.unit_id)].append(course)

    for key in keys:
        if not found[key]:
            name, unit_id = key
            course = Course(
                name=name,
                unit_id=unit_id,
                shift=shift or DEFAULT_SHIFT,
                degree=degree or DEFAULT_DEGREE,
                modality=DEFAULT_MODALITY,
            )
            session.add(course)
            found[key].append(course)
    await session.flush()

    return {pair: _pick(found[key], shift, degree).id for key, pair in keys.items()}


def _pick(courses: list[Course], shift: str | None, degree: str | None) -> Course:
    for wanted in (shift, DEFAULT_SHIFT):
        matching = [course for course in courses if course.shift == wanted]
        for course in matching:
            if course.degree == degree:
                return course
        if matching:
            return matching[0]
    return courses[0]
