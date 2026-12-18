"""Comparativos do Wrapped: distribuições pré-calculadas no Redis e percentis do aluno."""

import asyncio
import logging
from bisect import bisect_left
from collections.abc import Sequence

from pydantic import BaseModel, Field
from sigaa_client import Grade

from api.core.config import settings
from api.logger import event
from api.modules.wrapped.summary import (
    CourseProgress,
    GradesSummary,
    Wrapped,
    WrappedComparisons,
)
from api.redis import redis_client

# Só cursos com ao menos esse número de usuários registrados entram nas métricas por curso.
MIN_COURSE_USERS = 30
MAX_PERCENTILE = 99


def comparisons_key(year: int) -> str:
    return f"followw:wrapped:{year}:comparisons"


def normalize_course_name(name: str | None) -> str | None:
    if not name:
        return None
    normalized = name.strip().upper()
    return normalized or None


def annual_integralization_gain(progress: CourseProgress) -> float:
    return round(max(0.0, progress.end - progress.start), 1)


def estimated_attendance_hours(subjects_hours: int, attendance_percentage: int) -> int:
    """Mesmo arredondamento half-up do slide de frequência (`Math.round(h * p / 100)`)."""
    if subjects_hours <= 0 or attendance_percentage <= 0:
        return 0
    return (subjects_hours * attendance_percentage + 50) // 100


def ss_count(grades: GradesSummary) -> int:
    return next((item.count for item in grades.counts if item.grade is Grade.SS), 0)


def beats_percentage(values: Sequence[float], value: float) -> int | None:
    """Porcentagem de valores estritamente menores que `value`, limitada a 99%."""
    if not values:
        return None
    below = bisect_left(values, value)
    return min(MAX_PERCENTILE, round(100 * below / len(values)))


class WrappedBenchmarks(BaseModel):
    """Distribuições ordenadas gravadas em JSON no Redis para o Wrapped do ano."""

    integralization_by_course: dict[str, list[float]] = Field(default_factory=dict)
    hours_by_semester: dict[str, list[int]] = Field(default_factory=dict)
    ss_by_course: dict[str, list[int]] = Field(default_factory=dict)


def compute_comparisons(
    wrapped: Wrapped,
    benchmarks: WrappedBenchmarks,
    *,
    course_name: str | None,
    entry_semester: str | None,
) -> WrappedComparisons | None:
    course_key = normalize_course_name(course_name)
    semester_key = entry_semester.strip() if entry_semester else None

    integralization_percentile: int | None = None
    if wrapped.course_progress is not None and course_key:
        values = benchmarks.integralization_by_course.get(course_key)
        if values:
            integralization_percentile = beats_percentage(
                values, annual_integralization_gain(wrapped.course_progress)
            )

    attendance_hours_percentile: int | None = None
    if wrapped.attendance is not None and semester_key:
        hours = estimated_attendance_hours(
            wrapped.subjects.hours, wrapped.attendance.percentage
        )
        values = benchmarks.hours_by_semester.get(semester_key)
        if hours > 0 and values:
            attendance_hours_percentile = beats_percentage(values, hours)

    ss_percentile: int | None = None
    if wrapped.grades is not None and course_key:
        values = benchmarks.ss_by_course.get(course_key)
        if values:
            ss_percentile = beats_percentage(values, ss_count(wrapped.grades))

    if (
        integralization_percentile is None
        and attendance_hours_percentile is None
        and ss_percentile is None
    ):
        return None
    return WrappedComparisons(
        integralization_percentile=integralization_percentile,
        attendance_hours_percentile=attendance_hours_percentile,
        ss_percentile=ss_percentile,
    )


async def load_benchmarks(year: int) -> WrappedBenchmarks | None:
    """Lê o JSON comparativo do Redis; sem Redis ou sem chave, devolve `None`."""
    try:
        redis = redis_client()
        if redis is None:
            return None
        async with asyncio.timeout(settings.redis_timeout_seconds):
            raw = await redis.get(comparisons_key(year))
        if not raw:
            return None
        return WrappedBenchmarks.model_validate_json(raw)
    except Exception as error:  # noqa: BLE001 — Redis é opcional.
        event(
            "wrapped.comparisons.unavailable",
            level=logging.WARNING,
            error_type=type(error).__name__,
        )
        return None
