from datetime import time

from sigaa_client import CurriculumWorkload, Grade

from api.db.enums import LessonStatus
from api.modules.wrapped.summary import Persona

from .helpers import classroom, lesson, student, wrapped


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


def test_quase_la_vence_o_foguete():
    result = wrapped(
        *em_curso("a", "b", "c", "d"), workload=curso(250), integralization=75
    )

    assert result.persona is Persona.QUASE_LA


def test_mais_de_60_por_cento_de_ss_em_4_turmas_e_majestade():
    grades = (Grade.SS, Grade.SS, Grade.SS, Grade.MS)
    result = wrapped(
        *(classroom(f"t{i}", grade=grade) for i, grade in enumerate(grades))
    )

    assert result.persona is Persona.MAJESTADE_SS


def test_ss_em_poucas_turmas_ou_so_60_por_cento_nao_e_majestade():
    poucas = wrapped(*(classroom(f"t{i}", grade=Grade.SS) for i in range(3)))
    grades = (Grade.SS, Grade.SS, Grade.SS, Grade.MS, Grade.MS)
    metade = wrapped(
        *(classroom(f"t{i}", grade=grade) for i, grade in enumerate(grades))
    )

    assert poucas.persona is not Persona.MAJESTADE_SS
    assert metade.persona is not Persona.MAJESTADE_SS


def test_quatro_aulas_no_sabado_sao_lenda_do_sabado():
    # manhã inteira: 4 horas-aula, mas conta como uma aula
    aulas = tuple(
        lesson(day, LessonStatus.PRESENTE, time(8), time(11, 50))
        for day in ("2026-03-07", "2026-03-14", "2026-03-21", "2026-03-28")
    )

    quatro = wrapped(classroom("a", lessons=aulas))
    tres = wrapped(classroom("a", lessons=aulas[:3]))

    assert quatro.persona is Persona.SABADO
    assert tres.persona is not Persona.SABADO


def test_ima_de_gente_precisa_de_400_colegas():
    def turma(total: int):
        return classroom("a", students=tuple(student(str(i)) for i in range(total)))

    assert wrapped(turma(400)).persona is Persona.SOCIAL
    assert wrapped(turma(399)).persona is not Persona.SOCIAL
