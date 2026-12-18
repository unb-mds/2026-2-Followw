from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from api import academic_calendar
from api.cache import Freshness, freshness
from api.db.enums import LessonStatus
from api.db.models import OwnLink
from api.modules.classrooms.lessons import (
    ClassroomFrequencyView,
    FrequencySummary,
    Timetable,
    started,
)
from api.modules.classrooms.repository import FrequencyRepository
from api.modules.classrooms.service import (
    ClassroomServiceDep,
    ParticipantClassroom,
    details_ttl,
    to_classroom,
)
from api.sync import Cached, Context, SyncDep


def frequency_freshness(link: OwnLink, synced_at: datetime | None) -> Freshness:
    return freshness(synced_at, details_ttl(link))


async def sync_frequency(ctx: Context[OwnLink]) -> None:
    link = ctx.target
    frequency = await ctx.client.classrooms.get_classroom_frequency(link.front_end_id)
    timetable = Timetable.parse(link.row.classroom.schedule)
    await ctx.sync.db.write(
        lambda session: FrequencyRepository(session).save(
            link.row.id, frequency, timetable, datetime.now(UTC)
        )
    )


class ClassroomFrequencyResult(BaseModel):
    classroom: ParticipantClassroom
    frequency: ClassroomFrequencyView


class FrequencyService:
    def __init__(self, sync: SyncDep, classrooms: ClassroomServiceDep) -> None:
        self._sync = sync
        self._classrooms = classrooms

    async def get_frequency(self, classroom_id: str) -> ClassroomFrequencyView:
        link = await self._classrooms.get_link(classroom_id)
        [view] = await self.views([link])
        return view

    async def list_frequencies(self) -> list[ClassroomFrequencyResult]:
        links = await self._classrooms.list_links()
        curriculum = await self._classrooms.curriculum()
        return [
            ClassroomFrequencyResult(
                classroom=to_classroom(link, curriculum), frequency=view
            )
            for link, view in zip(links, await self.views(links), strict=True)
        ]

    async def mark_lessons(
        self, classroom_id: str, marks: dict[UUID, LessonStatus | None]
    ) -> None:
        link = await self._classrooms.get_link(classroom_id)
        now = academic_calendar.now()

        async def write(session: AsyncSession) -> None:
            repository = FrequencyRepository(session)
            for lesson_id, status in marks.items():
                lesson = await repository.get_lesson(link.row.classroom_id, lesson_id)
                if lesson is None:
                    raise HTTPException(
                        404, f"Aula {lesson_id} não encontrada na turma."
                    )
                if status is None:
                    await repository.delete_mark(link.row.id, lesson.id)
                elif not started(lesson, now):
                    raise HTTPException(422, f"A aula {lesson_id} ainda não começou.")
                elif not await repository.save_mark(link.row.id, lesson.id, status):
                    raise HTTPException(
                        409, f"O SIGAA já registrou a chamada da aula {lesson_id}."
                    )

        await self._sync.db.write(write)

    async def views(self, links: list[OwnLink]) -> list[ClassroomFrequencyView]:
        if not links:
            return []
        summaries = await self._sync.resolve_many(
            sync_frequency, links, _load_summaries
        )
        lessons = await self._sync.db.read(
            lambda session: FrequencyRepository(session).list_lessons(
                [link.row for link in links]
            )
        )
        now = academic_calendar.now()
        return [
            ClassroomFrequencyView.build(
                summary,
                lessons[link.row.classroom_id],
                now=now,
                workload=link.row.classroom.subject.hours,
            )
            for link, summary in zip(links, summaries, strict=True)
        ]


async def _load_summaries(
    session: AsyncSession, links: Sequence[OwnLink]
) -> list[Cached[FrequencySummary] | None]:
    saved = await FrequencyRepository(session).get_summaries(
        [link.row.id for link in links]
    )
    cached: list[Cached[FrequencySummary] | None] = []
    for link in links:
        found = saved.get(link.row.id)
        if found is None:
            cached.append(None)
            continue
        summary, synced_at = found
        cached.append(Cached(summary, synced_at, frequency_freshness(link, synced_at)))
    return cached


FrequencyServiceDep = Annotated[FrequencyService, Depends()]
