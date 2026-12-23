from collections import defaultdict
from collections.abc import Collection

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Course
from api.db.units import unit_ids

DEFAULT_SHIFT = "DIURNO"


async def course_ids(
    session: AsyncSession,
    pairs: Collection[tuple[str | None, str | None]],
    shift: str | None = None,
    degree: str | None = None,
    *,
    modality: str | None = None,
    preferred_id: int | None = None,
    confirmed: bool = False,
) -> dict[tuple[str, str], int]:
    """Resolve cursos por nome e unidade, usando os dados do perfil para desempatar."""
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
                degree=degree,
                modality=modality,
            )
            session.add(course)
            found[key].append(course)
    await session.flush()

    def priority(course: Course) -> tuple[bool, ...]:
        return (
            # A matriz do histórico vale mais que os dados do perfil.
            confirmed and course.id == preferred_id,
            modality is not None and course.modality == modality,
            shift is not None and course.shift == shift,
            degree is not None and course.degree == degree,
            course.id == preferred_id,
            course.modality == "Presencial",
            course.shift == DEFAULT_SHIFT,
        )

    return {pair: max(found[key], key=priority).id for key, pair in keys.items()}
