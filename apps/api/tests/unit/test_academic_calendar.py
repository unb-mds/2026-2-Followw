from datetime import UTC, date, datetime

import pytest

from api.academic_calendar import (
    class_days,
    enrollment_adjusting,
    grades_closed,
    member_status,
    members_closed,
    members_frozen,
    no_class_reason,
    unlock_semesters,
    vacation_receipt_semester,
)
from api.db.enums import ClassroomStatus


def test_janela_de_desbloqueios_so_avanca_no_inicio_das_aulas_regulares(hoje):
    hoje(date(2027, 1, 15))
    assert unlock_semesters() == ["2026.1", "2026.2", "2026.4", "2027.1"]
    hoje(date(2027, 3, 15))
    assert unlock_semesters() == ["2026.2", "2026.4", "2027.1", "2027.2"]


@pytest.mark.parametrize(
    ("dia", "encerrada"), [(date(2026, 12, 22), False), (date(2026, 12, 23), True)]
)
def test_participantes_encerram_tres_dias_depois_do_fim_do_semestre(
    hoje, dia, encerrada
):
    hoje(dia)

    assert members_closed("2026.2") is encerrada


@pytest.mark.parametrize(
    ("synced_at", "congelada"),
    [
        (datetime(2026, 12, 18, tzinfo=UTC), False),
        # 22/12 às 23h em Brasília: ainda na tolerância.
        (datetime(2026, 12, 23, 2, tzinfo=UTC), False),
        (datetime(2026, 12, 23, 3, tzinfo=UTC), True),
    ],
)
def test_participantes_congelam_no_primeiro_sync_depois_da_tolerancia(
    hoje, synced_at, congelada
):
    hoje(date(2026, 12, 30))

    assert members_frozen("2026.2", synced_at) is congelada


def test_semestre_fora_do_calendario_usa_a_ordem_dos_semestres():
    assert members_frozen("2025.2", datetime(2025, 1, 1, tzinfo=UTC))
    assert member_status("2025.2") == ClassroomStatus.CONCLUIDO
    assert not members_closed("2030.1")
    assert member_status("2030.1") == ClassroomStatus.CURSANDO


@pytest.mark.parametrize(
    ("semestre", "dia", "encerrada"),
    [
        ("2026.1", date(2026, 7, 24), False),
        ("2026.1", date(2026, 7, 25), True),
        ("2026.2", date(2026, 12, 19), False),
        ("2026.2", date(2026, 12, 20), True),
    ],
)
def test_mencao_encerra_tres_dias_depois_da_consolidacao(
    hoje, semestre, dia, encerrada
):
    hoje(dia)

    assert grades_closed(semestre) is encerrada


def test_dias_letivos_excluem_feriado_e_semana_universitaria():
    days = set(class_days("2026.2"))
    assert date(2026, 8, 10) in days
    assert date(2026, 9, 7) not in days
    assert date(2026, 9, 21) not in days


def test_consulta_feriados_fora_do_periodo_de_aulas():
    assert no_class_reason(date(2026, 1, 1)) == "Confraternização Universal"
    assert no_class_reason(date(2027, 12, 25)) == "Natal"
    assert no_class_reason(date(2028, 1, 1)) == "Confraternização Universal"


def test_dias_letivos_cobrem_o_semestre_inteiro_e_so_existem_no_calendario():
    days = list(class_days("2026.2"))
    assert (days[0], days[-1]) == (date(2026, 8, 10), date(2026, 12, 14))
    assert list(class_days("2099.1")) == []


@pytest.mark.parametrize(
    ("dia", "ajustando"),
    [
        (date(2026, 7, 29), False),
        (date(2026, 7, 30), True),
        (date(2026, 8, 14), True),
        (date(2026, 8, 15), False),
    ],
)
def test_matricula_ajusta_as_turmas_do_fim_da_regular_ao_fim_da_extraordinaria(
    hoje, dia, ajustando
):
    hoje(dia)

    assert enrollment_adjusting("2026.2") is ajustando


def test_semestre_fora_do_calendario_nao_ajusta_matricula():
    assert enrollment_adjusting("1900.1") is False


@pytest.mark.parametrize(
    ("momento", "esperado"),
    [
        ("2026-12-22T06:59:00-03:00", None),
        ("2026-12-22T07:00:00-03:00", "2026.4"),
        ("2027-01-11T23:59:00-03:00", "2026.4"),
        ("2027-01-12T00:00:00-03:00", None),
    ],
)
def test_comprovante_de_ferias_vale_da_abertura_ate_inicio_das_aulas(
    monkeypatch, momento, esperado
):
    agora = datetime.fromisoformat(momento)
    monkeypatch.setattr("api.academic_calendar.now", lambda: agora)
    assert vacation_receipt_semester() == esperado
