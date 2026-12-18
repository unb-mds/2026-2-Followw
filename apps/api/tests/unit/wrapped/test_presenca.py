from datetime import time

from api import academic_calendar
from api.db.enums import LessonStatus
from api.modules.classrooms.lessons import Timetable

from .helpers import TODAY, classroom, classroom_id, lesson, presences, wrapped

PRESENTE, FALTA = LessonStatus.PRESENTE, LessonStatus.FALTA


def absent(count: int, total: int):
    """`count` faltas entre `total` aulas."""
    return (
        *presences(total - count),
        *(lesson(f"2026-05-{day + 10}", FALTA) for day in range(count)),
    )


def test_sem_frequencia_nao_conta_presenca():
    result = wrapped(classroom("a"))

    assert result.attendance is None
    assert result.least_loved == []
    assert result.most_loved is None


def test_conta_so_as_aulas_que_ja_aconteceram():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-12-01", PRESENTE),
                lesson("2026-12-02", FALTA),
                lesson("2026-12-02", LessonStatus.CANCELADA, time(14)),
                lesson("2026-12-10", PRESENTE),
                lesson("2026-12-11", LessonStatus.NAO_REGISTRADA),
            ),
        )
    )

    assert result.attendance is not None
    assert (
        result.attendance.lessons,
        result.attendance.presences,
        result.attendance.absences,
        result.attendance.percentage,
    ) == (2, 2, 2, 50)


def test_aulas_marcadas_pelo_aluno_nao_contam():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", PRESENTE),
                lesson("2026-03-04", FALTA),
                lesson("2026-03-06", FALTA, marked=True),
                lesson("2026-03-09", PRESENTE, time(7), time(8, 50), marked=True),
            ),
        )
    )

    assert result.attendance is not None
    assert (
        result.attendance.lessons,
        result.attendance.presences,
        result.attendance.absences,
        result.attendance.percentage,
        result.attendance.morning,
    ) == (2, 2, 2, 50, 0)


def test_soma_as_horas_em_sala_pelas_aulas_assistidas_com_horario():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", PRESENTE, time(8), time(9, 50)),
                lesson("2026-03-03", PRESENTE, time(10), time(11, 50)),
                lesson("2026-03-04", PRESENTE, None, None),
                lesson("2026-03-05", FALTA, time(10), time(11, 50)),
            ),
        )
    )

    assert result.attendance is not None
    assert result.attendance.hours == 4


def test_separa_as_aulas_da_manha_cedo_e_da_noite():
    result = wrapped(
        classroom("a", schedule="2M12", lessons=presences(1)),
        classroom("b", schedule="3T23"),
        classroom("c", schedule="4N12"),
    )
    days = [day for day in academic_calendar.class_days("2026.2") if day <= TODAY]
    expected_morning = len(Timetable.parse("2M12").plan(days))
    expected_night = len(Timetable.parse("4N12").plan(days))

    assert result.attendance is not None
    assert expected_morning > 0 and expected_night > 0
    assert (result.attendance.morning, result.attendance.night) == (
        expected_morning,
        expected_night,
    )


def test_dia_mais_dificil_e_o_de_mais_faltas_de_segunda_a_sabado():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", FALTA),
                lesson("2026-03-04", FALTA),
                lesson("2026-03-11", FALTA),
                lesson("2026-03-06", PRESENTE),
            ),
        )
    )

    assert result.attendance is not None
    assert result.attendance.toughest_weekdays == [3]
    assert [day.weekday for day in result.attendance.weekdays] == [1, 2, 3, 4, 5, 6]


def test_sem_faltas_nao_ha_dia_mais_dificil():
    result = wrapped(classroom("a", lessons=presences(3)))

    assert result.attendance is not None
    assert result.attendance.toughest_weekdays == []


def test_dois_dias_empatados_nas_faltas_sao_os_mais_dificeis():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", FALTA),
                lesson("2026-03-04", FALTA),
                lesson("2026-03-09", PRESENTE),
            ),
        )
    )

    assert result.attendance is not None
    assert result.attendance.toughest_weekdays == [1, 3]


def test_mais_de_dois_dias_empatados_nao_tem_dia_mais_dificil():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", FALTA),
                lesson("2026-03-03", FALTA),
                lesson("2026-03-04", FALTA),
            ),
        )
    )

    assert result.attendance is not None
    assert result.attendance.toughest_weekdays == []


def test_menos_amadas_tem_20_aulas_e_menos_de_90_por_cento():
    result = wrapped(
        classroom("a", lessons=absent(3, 20)),
        classroom("b", lessons=absent(10, 20)),
        classroom("c", lessons=absent(2, 20)),
        classroom("d", lessons=absent(5, 19)),
        classroom("e", lessons=presences(20)),
    )

    assert [subject.classroom_id for subject in result.least_loved] == [
        classroom_id("b"),
        classroom_id("a"),
    ]
    assert (
        result.least_loved[0].name,
        result.least_loved[0].absences,
        result.least_loved[0].presences,
    ) == ("DISCIPLINA B1", 20, 20)


def test_mais_amada_tem_90_por_cento_e_no_empate_mais_presencas():
    result = wrapped(
        classroom("a", lessons=absent(10, 20)),
        classroom("b", lessons=presences(5)),
        classroom("c", lessons=presences(8)),
        classroom("d", lessons=(*presences(9), lesson("2026-06-01", FALTA))),
    )

    assert result.most_loved is not None
    assert result.most_loved.classroom_id == classroom_id("c")


def test_menos_amadas_e_mais_amada_aparecem_de_forma_independente():
    so_menos = wrapped(classroom("a", lessons=absent(3, 20)))
    assert [subject.classroom_id for subject in so_menos.least_loved] == [
        classroom_id("a")
    ]
    assert so_menos.most_loved is None

    so_mais = wrapped(classroom("a", lessons=presences(20)))
    assert so_mais.least_loved == []
    assert so_mais.most_loved is not None
    assert so_mais.most_loved.classroom_id == classroom_id("a")

    # 85% fica abaixo de 90%, então não entra como mais amada
    abaixo_de_90 = wrapped(classroom("a", lessons=absent(3, 17)))
    assert abaixo_de_90.most_loved is None


def test_presencas_e_faltas_sao_contadas_em_horas_aula():
    atrasado = lesson("2026-03-04", PRESENTE).model_copy(update={"absences": 1})
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", PRESENTE),
                lesson("2026-03-03", FALTA, time(10), time(10, 55)),
                atrasado,
            ),
        )
    )

    assert result.attendance is not None
    assert (
        result.attendance.lessons,
        result.attendance.presences,
        result.attendance.absences,
        result.attendance.percentage,
    ) == (3, 3, 2, 60)


def test_falta_sem_horas_aula_nao_divide_por_zero():
    falta_zerada = lesson("2026-03-04", FALTA).model_copy(update={"absences": 0})
    result = wrapped(classroom("a", lessons=(falta_zerada,)))

    assert result.attendance is not None
    assert (
        result.attendance.lessons,
        result.attendance.presences,
        result.attendance.absences,
        result.attendance.percentage,
    ) == (1, 0, 0, 0)
