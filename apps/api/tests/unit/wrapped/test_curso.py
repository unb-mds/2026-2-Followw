from sigaa_client import CurriculumWorkload, Grade

from .helpers import classroom, wrapped

# 1000h concluídas de 3000h.
WORKLOAD = CurriculumWorkload(
    total=3000, pending_mandatory=1500, pending_optional=300, pending_complementary=200
)


def test_soma_as_aprovadas_do_ano_e_preve_as_em_curso():
    result = wrapped(
        classroom("a", semester="2026.1", grade=Grade.MS),
        classroom("b", current=True),
        workload=WORKLOAD,
        integralization=33,
    )

    assert result.course_progress is not None
    assert result.course_progress.model_dump() == {
        "start": 31.3,
        "end": 35.3,
        "hours": 120,
    }


def test_turma_fora_da_lista_ativa_sem_mencao_nao_entra_na_previsao():
    result = wrapped(
        classroom("a", semester="2026.1", grade=Grade.MS),
        classroom("b"),
        workload=WORKLOAD,
        integralization=33,
    )

    assert result.course_progress is not None
    assert (
        result.course_progress.start,
        result.course_progress.end,
        result.course_progress.hours,
    ) == (31.3, 33.3, 60)


def test_aprovacao_em_turma_atual_ja_conta_no_total_oficial():
    result = wrapped(
        classroom("a", current=True, grade=Grade.SS),
        workload=WORKLOAD,
        integralization=33,
    )

    assert result.course_progress is not None
    assert (result.course_progress.start, result.course_progress.end) == (31.3, 33.3)


def test_reprovacao_modulo_livre_e_materia_repetida_nao_contam():
    result = wrapped(
        classroom("a", semester="2026.1", grade=Grade.MI),
        classroom("b", semester="2026.1", grade=Grade.SS),
        classroom("c", semester="2026.1", grade=Grade.MM),
        classroom("c", current=True),
        matriz={"A1": "required", "C1": "required"},
        workload=WORKLOAD,
        integralization=33,
    )

    assert result.course_progress is not None
    assert result.course_progress.hours == 60


def test_previsao_nao_passa_do_que_falta_na_categoria():
    quase = WORKLOAD.model_copy(update={"pending_optional": 30})
    result = wrapped(
        classroom("a", current=True),
        workload=quase,
        matriz={"A1": "optional"},
        integralization=33,
    )

    assert result.course_progress is not None
    assert result.course_progress.hours == 30


def test_sem_avanco_ou_com_curso_vazio_ou_concluido_nao_ha_progresso():
    aprovada = classroom("a", semester="2026.1", grade=Grade.SS)

    assert wrapped(workload=WORKLOAD, integralization=33).course_progress is None
    assert (
        wrapped(aprovada, workload=WORKLOAD, integralization=0).course_progress is None
    )
    assert (
        wrapped(aprovada, workload=WORKLOAD, integralization=100).course_progress
        is None
    )
    assert wrapped(aprovada, integralization=33).course_progress is None


def test_materia_repetida_em_curso_e_aprovada_independe_da_ordem():
    em_curso = classroom("c", semester="2026.2", current=True)
    aprovada = classroom("c", semester="2026.1", grade=Grade.MM)

    primeiro = wrapped(em_curso, aprovada, workload=WORKLOAD, integralization=33)
    segundo = wrapped(aprovada, em_curso, workload=WORKLOAD, integralization=33)

    assert primeiro.course_progress == segundo.course_progress
    assert primeiro.course_progress is not None
    assert (primeiro.course_progress.start, primeiro.course_progress.end) == (
        31.3,
        33.3,
    )


def test_pendencias_acima_do_total_nao_geram_previsao():
    invalido = WORKLOAD.model_copy(update={"total": 1990})
    result = wrapped(
        classroom("a", current=True), workload=invalido, integralization=20
    )
    assert result.course_progress is None
