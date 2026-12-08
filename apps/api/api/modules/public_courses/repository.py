import re
import uuid

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Course, Curriculum, CurriculumComponent, Subject
from api.db.search import contains_all_terms

_TRACK_PATTERN = r" - (?:Presencial|[AÀ] Distância) - (.+) - [DN]$"
_TRACK_RE = re.compile(_TRACK_PATTERN, re.IGNORECASE)


def curriculum_track(matrix: str) -> str | None:
    match = _TRACK_RE.search(matrix)
    return match[1] if match else None


class PublicCourseRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_courses(
        self, q: str | None, unit_id: int | None, page: int, page_size: int
    ) -> tuple[list[tuple[Course, str | None, int | None, str | None]], int]:
        track = func.substring(Curriculum.matrix, f"(?i){_TRACK_PATTERN}").label(
            "track"
        )
        variants = (
            select(Curriculum.course_id, Curriculum.sigaa_id, Curriculum.shift, track)
            .where(track.is_not(None))
            .ext(distinct_on(Curriculum.course_id, Curriculum.shift, track))
            .order_by(
                Curriculum.course_id,
                Curriculum.shift,
                track,
                Curriculum.active.desc(),
                Curriculum.valid_from.desc(),
                Curriculum.sigaa_id.desc(),
            )
            .subquery()
        )
        # O catálogo público do SIGAA importa apenas cursos de graduação.
        conditions = [Course.sigaa_id.is_not(None)]
        if q is not None:
            conditions.append(
                contains_all_terms(
                    func.concat_ws(" ", Course.name, variants.c.track), q
                )
            )
        if unit_id is not None:
            conditions.append(Course.unit_id == unit_id)
        query = (
            select(Course, variants.c.track, variants.c.sigaa_id, variants.c.shift)
            .outerjoin(variants, variants.c.course_id == Course.id)
            .where(*conditions)
        )
        total = (
            await self._session.scalar(
                select(func.count()).select_from(query.subquery())
            )
            or 0
        )
        offset = (page - 1) * page_size
        if offset >= total:
            return [], total
        rows = await self._session.execute(
            query.order_by(Course.name, Course.id, variants.c.track, variants.c.shift)
            .offset(offset)
            .limit(page_size)
        )
        return [
            (course, name, matrix, shift) for course, name, matrix, shift in rows
        ], total

    async def get_course(self, course_id: int) -> Course | None:
        return await self._session.get(Course, course_id)

    async def list_curricula(self, course_id: int) -> list[Curriculum]:
        return list(
            await self._session.scalars(
                select(Curriculum)
                .where(Curriculum.course_id == course_id)
                .order_by(Curriculum.valid_from, Curriculum.sigaa_id)
            )
        )

    async def list_components(
        self, curriculum_id: uuid.UUID
    ) -> list[tuple[CurriculumComponent, Subject | None]]:
        rows = await self._session.execute(
            select(CurriculumComponent, Subject)
            .outerjoin(Subject, Subject.code == CurriculumComponent.subject_code)
            .where(CurriculumComponent.curriculum_id == curriculum_id)
            .order_by(CurriculumComponent.period, CurriculumComponent.subject_code)
        )
        return [(component, subject) for component, subject in rows]
