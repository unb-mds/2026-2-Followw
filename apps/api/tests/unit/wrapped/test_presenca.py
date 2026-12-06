from datetime import time

from api.db.enums import LessonStatus

from .helpers import classroom, classroom_id, lesson, presences, wrapped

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
        result.attendance.cancelled,
        result.attendance.percentage,
    ) == (2, 2, 2, 1, 50)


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
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", PRESENTE, time(8)),
                lesson("2026-03-03", PRESENTE, time(10)),
                lesson("2026-03-04", PRESENTE, time(19)),
                lesson("2026-03-05", FALTA, time(8)),
            ),
        )
    )

    assert result.attendance is not None
    assert (result.attendance.morning, result.attendance.night) == (1, 1)


def test_maior_sequencia_de_presencas_atravessa_as_turmas_em_ordem():
    result = wrapped(
        classroom(
            "a",
            lessons=(
                lesson("2026-03-02", PRESENTE),
                lesson("2026-03-04", PRESENTE),
                lesson("2026-03-06", FALTA),
            ),
        ),
        classroom(
            "b",
            lessons=(
                lesson("2026-03-03", PRESENTE),
                lesson("2026-03-05", PRESENTE),
                lesson("2026-03-07", PRESENTE),
            ),
        ),
    )

    assert result.attendance is not None
    assert result.attendance.longest_streak == 4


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
    assert result.attendance.toughest_weekday == 3
    assert [day.weekday for day in result.attendance.weekdays] == [1, 2, 3, 4, 5, 6]


def test_sem_faltas_nao_ha_dia_mais_dificil():
    result = wrapped(classroom("a", lessons=presences(3)))

    assert result.attendance is not None
    assert result.attendance.toughest_weekday is None


def test_materias_que_menos_gostou_de_ir_seguem_a_proporcao_de_faltas():
    result = wrapped(
        classroom("a", lessons=absent(1, 10)),
        classroom("b", lessons=absent(5, 10)),
        classroom("c", lessons=absent(2, 4)),
        classroom("d", lessons=absent(3, 10)),
        classroom("e", lessons=presences(10)),
    )

    assert [subject.classroom_id for subject in result.least_loved] == [
        classroom_id("b"),
        classroom_id("c"),
        classroom_id("d"),
    ]
    assert (
        result.least_loved[0].name,
        result.least_loved[0].absences,
        result.least_loved[0].presences,
    ) == ("DISCIPLINA B1", 10, 10)


def test_mais_frequentada_tem_menos_faltas_e_no_empate_mais_presencas():
    result = wrapped(
        classroom("a", lessons=presences(5)),
        classroom("b", lessons=presences(8)),
        classroom("c", lessons=(*presences(9), lesson("2026-06-01", FALTA))),
    )

    assert result.most_loved is not None
    assert result.most_loved.classroom_id == classroom_id("b")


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
    assert (result.most_loved.presences, result.most_loved.absences) == (3, 2)
