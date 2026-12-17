from dataclasses import replace
from datetime import time

import pytest
from sigaa_client import CurriculumWorkload, Grade

from api.db.enums import LessonStatus
from api.modules.wrapped.summary import Persona

from .helpers import classroom, lesson, presences, student, wrapped


def curso(pending: int) -> CurriculumWorkload:
    return CurriculumWorkload(
        total=1000,
        pending_mandatory=pending,
        pending_optional=0,
        pending_complementary=0,
    )


def em_curso(*names: str):
    return tuple(classroom(name, kind="mandatory", current=True) for name in names)


def test_quem_termina_o_ano_com_90_por_cento_esta_quase_la():
    result = wrapped(*em_curso("a"), workload=curso(100), integralization=90)

    assert result.persona is Persona.QUASE_LA


def test_avancar_20_pontos_no_curso_e_foguete():
    result = wrapped(
        *em_curso("a", "b", "c", "d"), workload=curso(800), integralization=20
    )

    assert result.persona is Persona.FOGUETE


def test_desbloqueia_quase_la_e_foguete_em_ordem_de_raridade():
    result = wrapped(
        *em_curso("a", "b", "c", "d"), workload=curso(250), integralization=75
    )

    assert result.persona is Persona.FOGUETE
    assert result.unlocked_personas == [Persona.FOGUETE, Persona.QUASE_LA]


def test_mais_de_60_por_cento_de_ss_em_4_turmas_e_majestade():
    grades = (Grade.SS, Grade.SS, Grade.SS, Grade.MS)
    result = wrapped(
        *(classroom(f"t{i}", grade=grade) for i, grade in enumerate(grades))
    )

    assert result.persona is Persona.MAJESTADE_SS


def test_majestade_aceita_poucas_mencoes_mas_exige_mais_de_60_por_cento_de_ss():
    poucas = wrapped(*(classroom(f"t{i}", grade=Grade.SS) for i in range(3)))
    grades = (Grade.SS, Grade.SS, Grade.SS, Grade.MS, Grade.MS)
    metade = wrapped(
        *(classroom(f"t{i}", grade=grade) for i, grade in enumerate(grades))
    )

    assert poucas.persona is Persona.MAJESTADE_SS
    assert metade.persona is not Persona.MAJESTADE_SS


def test_multitarefas_exige_sete_materias_no_mesmo_semestre():
    turmas = tuple(classroom(f"t{i}", semester="2026.1") for i in range(7))
    outra_turma = replace(
        classroom("duplicada", semester="2026.1"), subject=turmas[0].subject
    )

    assert wrapped(*turmas).persona is Persona.MULTITAREFAS
    assert wrapped(*turmas[:6], outra_turma).persona is Persona.CONSTANTE
    assert (
        wrapped(*turmas[:6], replace(turmas[6], semester="2026.2")).persona
        is Persona.CONSTANTE
    )
    assert (
        wrapped(*turmas[:6], replace(turmas[6], semester="2025.1")).persona
        is Persona.CONSTANTE
    )


def test_multitarefas_fica_depois_do_foguete_e_antes_de_presenca_inabalavel():
    turmas = em_curso(*(f"t{i}" for i in range(7)))
    com_presencas = (replace(turmas[0], lessons=presences(20)), *turmas[1:])

    assert wrapped(*com_presencas).persona is Persona.MULTITAREFAS
    assert (
        wrapped(*com_presencas, workload=curso(800), integralization=20).persona
        is Persona.FOGUETE
    )


def test_materia_com_horario_no_sabado_desbloqueia_sem_chamada():
    turma = replace(em_curso("a")[0], schedule="27M12")
    result = wrapped(turma, workload=curso(100), integralization=90)

    assert result.unlocked_personas == [Persona.SABADO, Persona.QUASE_LA]


def test_reposicao_no_sabado_nao_e_materia_de_sabado():
    aula = lesson("2026-03-07", LessonStatus.PRESENTE)
    turma = replace(classroom("a", lessons=(aula,)), schedule="2M12")

    assert Persona.SABADO not in wrapped(turma).unlocked_personas


def test_ima_de_gente_precisa_de_400_colegas():
    def turma(total: int):
        return classroom("a", students=tuple(student(str(i)) for i in range(total)))

    assert wrapped(turma(400)).persona is Persona.SOCIAL
    assert wrapped(turma(399)).persona is not Persona.SOCIAL


def test_ritmo_constante_quando_nenhuma_outra_personalidade_foi_desbloqueada():
    assert wrapped(classroom("a")).unlocked_personas == [Persona.CONSTANTE]


@pytest.mark.parametrize(
    ("horario", "personalidade"),
    [(time(8, 29), Persona.MATINAL), (time(18), Persona.NOTURNA)],
)
def test_desbloqueia_com_60_por_cento_das_aulas_com_chamada_no_horario(
    horario: time, personalidade: Persona
):
    fim = time(horario.hour + 1, 30)
    aulas = tuple(
        aula.model_copy(update={"end_time": fim}) for aula in presences(3, at=horario)
    ) + (
        lesson("2026-03-05", LessonStatus.FALTA, horario, fim),
        lesson("2026-03-06", LessonStatus.FALTA, horario, fim),
        lesson("2026-03-09", LessonStatus.NAO_REGISTRADA, horario),
        lesson("2026-03-10", LessonStatus.CANCELADA, horario),
    )
    outras_aulas = presences(12, at=time(8, 30)) + tuple(
        aula.model_copy(update={"end_time": time(19, 50)})
        for aula in presences(12, at=time(17, 59))
    )

    assert personalidade in wrapped(classroom("a", lessons=aulas)).unlocked_personas
    assert (
        personalidade
        in wrapped(classroom("a", lessons=(*aulas, *outras_aulas))).unlocked_personas
    )
    assert (
        personalidade
        not in wrapped(
            classroom("a", lessons=(*aulas[1:], *outras_aulas))
        ).unlocked_personas
    )
    assert (
        personalidade
        not in wrapped(classroom("a", lessons=outras_aulas)).unlocked_personas
    )
