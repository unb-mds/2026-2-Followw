"""Regras que dependem do calendário acadêmico da UnB (`unb_browser`)."""

import enum
import re
from collections.abc import Iterator
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from unb_browser import CalendarEventCategory, load_academic_calendar

from api.db.enums import ClassroomStatus

_BRASILIA = ZoneInfo("America/Sao_Paulo")
_SEMESTER = re.compile(r"([0-9]{4})\.([0-9])")
# Dá tempo de o último sync da turma marcar os alunos como concluídos.
MEMBERS_TOLERANCE = timedelta(days=3)
STATISTICS_TOLERANCE = timedelta(days=30)
# Docente que consolida a turma com atraso ainda tem a menção lida.
GRADES_TOLERANCE = timedelta(days=3)
_NO_CLASS = {
    CalendarEventCategory.HOLIDAY,
    CalendarEventCategory.OPTIONAL_HOLIDAY,
    CalendarEventCategory.UNIVERSITY_WEEK,
}


class Event(str, enum.Enum):
    """Os ids dos eventos do calendário que as regras usam."""

    REGULAR_ENROLLMENT = "regular_enrollment"
    EXTRAORDINARY_ENROLLMENT = "extraordinary_enrollment"
    GRADES_CONSOLIDATION = "grades_consolidation"
    SEMESTER_END = "semester_end"


def now() -> datetime:
    return datetime.now(_BRASILIA)


def today() -> date:
    return now().date()


def ended(
    semester: str,
    event: Event,
    tolerance: timedelta = timedelta(),
    on: date | None = None,
) -> bool:
    calendar = load_academic_calendar()
    semester_calendar = calendar.get_semester(semester)
    if semester_calendar is None:
        # Fora do calendário: o semestre anterior a ele já acabou, o posterior não.
        return semester < min(calendar.semesters)
    end = next((e.end_date for e in semester_calendar.events if e.id == event), None)
    return end is not None and (on or today()) > end + tolerance


def local_date(at: datetime) -> date:
    return at.astimezone(_BRASILIA).date()


def parse_semester(value: str) -> tuple[int, int] | None:
    """O semestre `AAAA.P` como (ano, período) ordenável; `None` fora do formato."""
    match = _SEMESTER.fullmatch(value)
    return (int(match[1]), int(match[2])) if match else None


def unlock_semesters() -> list[str]:
    """Dois períodos regulares já iniciados, o próximo e os verões entre eles."""
    semesters = load_academic_calendar().semesters
    day = today()
    regular = sorted(code for code in semesters if code.endswith((".1", ".2")))
    started = sum(semesters[code].classes.start <= day for code in regular)
    window = regular[max(0, started - 2) : started + 1]
    if not window:
        return []
    return [
        code
        for code in sorted(semesters)
        if code in window or (code.endswith(".4") and window[0] < code < window[-1])
    ]


def enrollment_adjusting(semester: str) -> bool:
    """Do fim da matrícula regular ao da extraordinária: as turmas ainda ganham e perdem alunos."""
    calendar = load_academic_calendar().get_semester(semester)
    if calendar is None:
        return False
    ends = {e.id: e.end_date for e in calendar.events}
    start = ends.get(Event.REGULAR_ENROLLMENT)
    end = ends.get(Event.EXTRAORDINARY_ENROLLMENT)
    return start is not None and end is not None and start < today() <= end


def vacation_receipt_semester() -> str | None:
    """Período de férias entre a abertura da matrícula e o início das aulas."""
    current = now()
    for semester in load_academic_calendar().list_semesters():
        if (
            not semester.semester.endswith(".4")
            or current.date() > semester.classes.start
        ):
            continue
        start = next(
            (e for e in semester.events if e.id == Event.REGULAR_ENROLLMENT), None
        )
        if start and current >= datetime.combine(
            start.start_date, start.start_time or time.min, _BRASILIA
        ):
            return semester.semester
    return None


def members_closed(semester: str) -> bool:
    """A tolerância do fim do semestre já passou: falta só o último sync dos participantes."""
    return ended(semester, Event.SEMESTER_END, MEMBERS_TOLERANCE)


def members_frozen(semester: str, synced_at: datetime) -> bool:
    """Os participantes sincronizados depois da tolerância não são ressincronizados."""
    return ended(semester, Event.SEMESTER_END, MEMBERS_TOLERANCE, local_date(synced_at))


def statistics_closed(semester: str, at: datetime | None = None) -> bool:
    """A janela de atualização já terminou na data consultada?"""
    return ended(
        semester,
        Event.SEMESTER_END,
        STATISTICS_TOLERANCE,
        local_date(at) if at else None,
    )


def grades_closed(semester: str) -> bool:
    """A tolerância da consolidação já passou: a menção já deveria estar lançada."""
    return ended(semester, Event.GRADES_CONSOLIDATION, GRADES_TOLERANCE)


def equivalence_ended(end_semester: str) -> bool:
    """Equivalências específicas encerram ao fim inclusivo de `end_semester`."""
    return ended(end_semester, Event.SEMESTER_END)


def member_status(semester: str) -> ClassroomStatus:
    if ended(semester, Event.SEMESTER_END):
        return ClassroomStatus.CONCLUIDO
    return ClassroomStatus.CURSANDO


def no_class_reason(day: date) -> str | None:
    """Feriado, recesso ou dia fora do período de aulas do semestre."""
    calendar = load_academic_calendar()
    for holiday in calendar.holidays:
        if holiday.start_date <= day <= holiday.end_date:
            return holiday.name
    for semester in calendar.list_semesters():
        if not semester.period.start <= day <= semester.period.end:
            continue
        for event in semester.events:
            if (
                event.category in _NO_CLASS
                and event.start_date <= day <= event.end_date
            ):
                return event.name
        if not semester.classes.start <= day <= semester.classes.end:
            return "Fora do período de aulas"
    return None


def class_days(semester: str) -> Iterator[date]:
    """Os dias letivos do semestre, sem feriados e semana universitária."""
    calendar = load_academic_calendar()
    semester_calendar = calendar.get_semester(semester)
    if semester_calendar is None:
        return
    start, end = semester_calendar.classes.start, semester_calendar.classes.end
    no_class = {
        day
        for event in (*calendar.holidays, *semester_calendar.events)
        if event.category in _NO_CLASS
        for day in _days(max(event.start_date, start), min(event.end_date, end))
    }
    for day in _days(start, end):
        if day not in no_class:
            yield day


def _days(start: date, end: date) -> Iterator[date]:
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)
