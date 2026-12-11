from datetime import date

import pytest

from unb_browser import (
    Calendar,
    CalendarEventCategory,
    CalendarHoliday,
    UnbBrowser,
)


def test_calendario_traz_os_semestres_do_recurso() -> None:
    cal = Calendar()
    sem_2026_1 = cal.get_semester("2026.1")
    assert sem_2026_1 is not None
    assert sem_2026_1.semester == "2026.1"
    assert sem_2026_1.period.start == date(2026, 2, 23)
    assert sem_2026_1.period.end == date(2026, 7, 23)
    assert sem_2026_1.classes.start == date(2026, 3, 16)
    assert sem_2026_1.classes.end == date(2026, 7, 18)
    assert sem_2026_1.classes.instructional_days == 100

    event_ids = {e.id for e in sem_2026_1.events}
    assert "regular_enrollment" in event_ids
    assert "enrollment_processing" in event_ids
    assert "enrollment_results" in event_ids
    assert "re_enrollment_period" in event_ids
    assert "re_enrollment_processing" in event_ids
    assert "re_enrollment_results" in event_ids
    assert "extraordinary_enrollment" in event_ids
    assert "registration_partial_suspend" in event_ids
    assert "registration_general_suspend" in event_ids
    assert "quarter_semester" in event_ids

    enrollment_events = [
        e for e in sem_2026_1.events if e.category == CalendarEventCategory.ENROLLMENT
    ]
    assert len(enrollment_events) > 0


def test_calendario_mantem_os_eventos_de_matricula_ja_cadastrados() -> None:
    cal = Calendar()
    expected_regular_cycle = {
        "regular_enrollment",
        "enrollment_processing",
        "enrollment_results",
        "re_enrollment_period",
        "re_enrollment_processing",
        "re_enrollment_results",
        "extraordinary_enrollment",
        "registration_partial_suspend",
        "registration_general_suspend",
        "classes_start",
        "classes_end",
        "grades_consolidation",
        "semester_end",
        "student_dismissal_processing",
    }
    for sem_id in ["2026.1", "2026.2", "2027.1", "2027.2"]:
        sem = cal.get_semester(sem_id)
        assert sem is not None, f"Semestre {sem_id} não encontrado"
        event_ids = {e.id for e in sem.events}
        missing = expected_regular_cycle - event_ids
        assert not missing, f"Semestre {sem_id} está sem as etapas: {missing}"

    expected_summer_cycle = expected_regular_cycle - {
        "re_enrollment_period",
        "re_enrollment_processing",
        "re_enrollment_results",
        "registration_general_suspend",
        "student_dismissal_processing",
    }
    for sem_id in ["2026.4", "2027.4"]:
        sem = cal.get_semester(sem_id)
        assert sem is not None, f"Semestre de verão {sem_id} não encontrado"
        event_ids = {e.id for e in sem.events}
        missing = expected_summer_cycle - event_ids
        assert not missing, f"Semestre de verão {sem_id} está sem as etapas: {missing}"


def test_calendario_publica_as_datas_de_2026_do_verao_2025_4() -> None:
    summer = Calendar().get_semester("2025.4")
    assert summer is not None
    assert (summer.period.start, summer.period.end) == (
        date(2025, 12, 23),
        date(2026, 2, 20),
    )
    assert (summer.classes.start, summer.classes.end) == (
        date(2026, 1, 5),
        date(2026, 2, 14),
    )
    assert summer.classes.instructional_days == 36
    assert all(event.start_date >= date(2026, 1, 1) for event in summer.events)
    events = {event.id: (event.start_date, event.end_date) for event in summer.events}
    expected = {
        "extraordinary_enrollment": (date(2026, 1, 2), date(2026, 1, 5)),
        "classes_start": (date(2026, 1, 5), date(2026, 1, 5)),
        "quarter_semester": (date(2026, 1, 14), date(2026, 1, 14)),
        "registration_partial_suspend": (date(2026, 1, 24), date(2026, 1, 24)),
        "half_semester": (date(2026, 1, 24), date(2026, 1, 24)),
        "three_quarters_semester": (date(2026, 2, 4), date(2026, 2, 4)),
        "classes_end": (date(2026, 2, 14), date(2026, 2, 14)),
        "carnival_monday": (date(2026, 2, 16), date(2026, 2, 16)),
        "carnival": (date(2026, 2, 17), date(2026, 2, 17)),
        "ash_wednesday": (date(2026, 2, 18), date(2026, 2, 18)),
        "grades_consolidation": (date(2026, 2, 19), date(2026, 2, 19)),
        "semester_end": (date(2026, 2, 20), date(2026, 2, 20)),
    }
    assert events == expected


def test_calendario_usa_o_periodo_letivo_publicado_pela_saa_para_2026_2() -> None:
    semester = Calendar().get_semester("2026.2")
    assert semester is not None
    assert (semester.period.start, semester.period.end) == (
        date(2026, 7, 22),
        date(2026, 12, 19),
    )
    events = {event.id: event for event in semester.events}
    assert events["registration_general_suspend"].start_date == semester.period.start
    assert events["semester_end"].start_date == semester.period.end
    assert events["semester_end"].end_date == semester.period.end


def test_calendario_publica_as_datas_da_matricula_de_verao_2026_4() -> None:
    summer = Calendar().get_semester("2026.4")
    assert summer is not None
    assert (summer.period.start, summer.period.end) == (
        date(2026, 12, 22),
        date(2027, 2, 22),
    )
    events = {event.id: (event.start_date, event.end_date) for event in summer.events}
    expected = {
        "regular_enrollment": (date(2026, 12, 22), date(2026, 12, 28)),
        "enrollment_processing": (date(2026, 12, 29), date(2026, 12, 30)),
        "enrollment_results": (date(2026, 12, 30), date(2026, 12, 30)),
        "extraordinary_enrollment": (date(2027, 1, 4), date(2027, 1, 8)),
        "registration_partial_suspend": (date(2027, 1, 27), date(2027, 1, 27)),
        "grades_consolidation": (date(2027, 2, 19), date(2027, 2, 19)),
    }
    assert {event_id: events[event_id] for event_id in expected} == expected


def test_calendario_carrega_os_feriados_compartilhados() -> None:
    calendar = Calendar().get_calendar()
    assert len(calendar.holidays) > 0
    assert all(
        isinstance(holiday, CalendarHoliday)
        and holiday.category == CalendarEventCategory.HOLIDAY
        for holiday in calendar.holidays
    )
    by_date = {holiday.start_date: holiday.name for holiday in calendar.holidays}
    assert by_date[date(2026, 1, 1)] == "Confraternização Universal"
    assert by_date[date(2026, 4, 5)] == "Páscoa"
    assert by_date[date(2026, 10, 4)] == "Eleições Gerais (1º Turno)"
    assert by_date[date(2026, 10, 25)] == "Eleições Gerais (2º Turno)"
    assert by_date[date(2027, 3, 28)] == "Páscoa"
    assert by_date[date(2027, 12, 25)] == "Natal"
    assert by_date[date(2028, 1, 1)] == "Confraternização Universal"
    assert all(
        event.category != CalendarEventCategory.HOLIDAY
        for semester in calendar.list_semesters()
        for event in semester.events
    )


@pytest.mark.parametrize(("semestre", "ano"), [("2026.4", 2026), ("2027.4", 2027)])
def test_calendario_inclui_as_vesperas_no_periodo_de_verao(
    semestre: str, ano: int
) -> None:
    summer = Calendar().get_semester(semestre)
    assert summer is not None
    events = {event.id: event for event in summer.events}
    for event_id, name, day in (
        ("christmas_eve", "Véspera de Natal", date(ano, 12, 24)),
        ("new_years_eve", "Véspera de Ano Novo", date(ano, 12, 31)),
    ):
        event = events[event_id]
        assert event.name == name
        assert (event.start_date, event.end_date) == (day, day)
        assert event.category == CalendarEventCategory.OPTIONAL_HOLIDAY
        assert summer.period.start <= day <= summer.period.end


@pytest.mark.parametrize(
    ("semestre", "segunda", "terca", "quarta"),
    [
        ("2025.4", date(2026, 2, 16), date(2026, 2, 17), date(2026, 2, 18)),
        ("2026.4", date(2027, 2, 8), date(2027, 2, 9), date(2027, 2, 10)),
    ],
)
def test_calendario_classifica_o_carnaval_de_verao_como_ponto_facultativo(
    semestre: str, segunda: date, terca: date, quarta: date
) -> None:
    summer = Calendar().get_semester(semestre)
    assert summer is not None
    events = {event.id: event for event in summer.events}
    assert events["carnival_monday"].name == "Segunda-feira de Carnaval"
    assert events["carnival_monday"].start_date == segunda
    assert events["carnival_monday"].category == CalendarEventCategory.OPTIONAL_HOLIDAY
    assert events["carnival"].name == "Carnaval"
    assert events["carnival"].start_date == terca
    assert events["carnival"].category == CalendarEventCategory.OPTIONAL_HOLIDAY
    assert events["ash_wednesday"].name == "Quarta-feira de Cinzas"
    assert events["ash_wednesday"].start_date == quarta
    assert events["ash_wednesday"].category == CalendarEventCategory.OTHER


def test_calendario_traz_o_recurso_de_2027() -> None:
    cal = Calendar()
    sem_2027_1 = cal.get_semester("2027.1")
    assert sem_2027_1 is not None
    assert sem_2027_1.classes.start == date(2027, 3, 15)
    assert sem_2027_1.classes.end == date(2027, 7, 16)

    sem_2027_2 = cal.get_semester("2027.2")
    assert sem_2027_2 is not None
    assert sem_2027_2.classes.instructional_days == 107


def test_calendario_devolve_none_para_semestre_inexistente() -> None:
    cal = Calendar()
    assert cal.get_semester("9999.1") is None


def test_calendario_lista_os_semestres() -> None:
    cal = Calendar()
    semesters = cal.list_semesters()
    sem_ids = [s.semester for s in semesters]
    assert "2025.4" in sem_ids
    assert "2026.1" in sem_ids
    assert "2026.2" in sem_ids
    assert "2026.4" in sem_ids
    assert "2027.1" in sem_ids
    assert "2027.2" in sem_ids
    assert "2027.4" in sem_ids


async def test_unb_browser_expoe_o_calendario() -> None:
    async with UnbBrowser() as browser:
        sem = browser.calendar.get_semester("2026.1")
        assert sem is not None
        assert sem.semester == "2026.1"
