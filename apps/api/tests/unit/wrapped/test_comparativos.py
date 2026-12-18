from sigaa_client import CurriculumWorkload, Grade

from api.db.enums import LessonStatus
from api.modules.wrapped.comparisons import (
    WrappedBenchmarks,
    beats_percentage,
    compute_comparisons,
    estimated_attendance_hours,
)

from .helpers import classroom, lesson, presences, wrapped


def test_calcula_percentis_a_partir_das_distribuicoes():
    turmas = (
        classroom(
            "a",
            semester="2026.1",
            hours=60,
            kind="mandatory",
            grade=Grade.SS,
            lessons=(*presences(3), lesson("2026-05-04", LessonStatus.FALTA)),
        ),
        classroom(
            "b",
            semester="2026.2",
            hours=60,
            kind="mandatory",
            grade=Grade.MS,
            lessons=presences(4),
        ),
    )
    workload = CurriculumWorkload(
        total=600,
        pending_mandatory=300,
        pending_optional=0,
        pending_complementary=0,
    )
    resumo = wrapped(
        *turmas, entry_semester="2024.2", workload=workload, integralization=50
    )
    # ganho: 120 / 600 = 20.0%, horas estimadas: round(120 * 88 / 100) = 106, SS: 1
    benchmarks = WrappedBenchmarks(
        integralization_by_course={
            "ENGENHARIA DE SOFTWARE": [5.0, 10.0, 15.0, 20.0, 25.0]
        },
        hours_by_semester={"2024.2": [60, 80, 100, 120]},
        ss_by_course={"ENGENHARIA DE SOFTWARE": [0, 0, 1, 2]},
    )

    result = compute_comparisons(
        resumo,
        benchmarks,
        course_name="  engenharia de software ",
        entry_semester="2024.2",
    )

    assert result is not None
    assert result.integralization_percentile == 60
    assert result.attendance_hours_percentile == 75
    assert result.ss_percentile == 50


def test_percentil_limita_em_99_e_retorna_zero_no_minimo():
    assert beats_percentage([], 10) is None
    assert beats_percentage([10, 20, 30], 10) == 0
    assert beats_percentage([10, 20, 30], 5) == 0
    assert beats_percentage([10, 20, 30], 999) == 99
    assert beats_percentage(list(range(200)), 199) == 99


def test_ignora_metricas_sem_grupo_ou_sem_dados():
    resumo = wrapped(classroom("a", semester="2026.1", hours=60))
    benchmarks = WrappedBenchmarks(
        integralization_by_course={"DIREITO": [10.0, 20.0]},
        hours_by_semester={"2025.1": [100, 200]},
        ss_by_course={"DIREITO": [0, 1, 2]},
    )

    assert (
        compute_comparisons(
            resumo,
            benchmarks,
            course_name="ENGENHARIA DE SOFTWARE",
            entry_semester="2024.2",
        )
        is None
    )


def test_horas_estimadas_usa_mesmo_arredondamento_do_slide():
    # 50 * 5 / 100 = 2.5 -> Math.round(2.5) == 3
    assert estimated_attendance_hours(50, 5) == 3
    assert estimated_attendance_hours(0, 90) == 0
    assert estimated_attendance_hours(120, 0) == 0
