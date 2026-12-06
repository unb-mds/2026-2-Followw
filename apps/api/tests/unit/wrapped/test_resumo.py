from sigaa_client import Grade, PostType

from api.db.enums import LessonStatus
from api.modules.wrapped.summary import Persona

from .helpers import classroom, lesson, post, presences, wrapped


def test_considera_so_as_turmas_do_ano():
    result = wrapped(
        classroom("a", semester="2026.1", hours=60),
        classroom("b", semester="2026.2", hours=30),
        classroom("d", semester="2025.2"),
    )

    assert (
        result.subjects.count,
        result.subjects.hours,
        result.subjects.semesters,
    ) == (2, 90, ["2026.1", "2026.2"])


def test_ordena_os_departamentos_pelo_numero_de_turmas():
    result = wrapped(classroom("a", unit="IE"), classroom("b"), classroom("c"))

    assert [(item.unit.code, item.count) for item in result.subjects.units] == [
        ("FCTE", 2),
        ("IE", 1),
    ]


def test_conta_os_posts_por_tipo_e_acha_a_turma_mais_tagarela():
    result = wrapped(
        classroom(
            "a",
            posts=(
                post(PostType.NEWS, "1"),
                post(PostType.MATERIAL, "2"),
                post(PostType.ASSESSMENT, "3"),
            ),
        ),
        classroom("b", posts=(post(PostType.NEWS, "4"), post(PostType.NEWS, "5"))),
    )

    assert result.posts is not None
    assert result.posts.model_dump() == {
        "materials": 1,
        "news": 3,
        "assessments": 1,
        "chattiest": {"name": "DISCIPLINA B1", "count": 2},
    }


def test_sem_posts_nao_ha_historia_dos_murais():
    assert wrapped(classroom("a")).posts is None


def test_distribui_as_mencoes_e_lista_as_materias_com_a_melhor():
    result = wrapped(
        classroom("a", grade=Grade.MS),
        classroom("b", grade=Grade.SS),
        classroom("c", grade=Grade.MS),
        classroom("d"),
    )

    assert result.grades is not None
    assert result.grades.model_dump(mode="json") == {
        "counts": [{"grade": "SS", "count": 1}, {"grade": "MS", "count": 2}],
        "total": 3,
        "best": ["DISCIPLINA B1"],
        "pending": 1,
    }


def test_sem_mencoes_nao_ha_historia_de_mencoes():
    assert wrapped(classroom("a")).grades is None


def test_quem_quase_nao_falta_tem_presenca_inabalavel():
    assert wrapped(classroom("a", lessons=presences(25))).persona is Persona.INABALAVEL


def test_quem_falta_bastante_vira_mestre_do_calculo_de_faltas():
    faltas = tuple(
        lesson(day, LessonStatus.FALTA)
        for day in ("2026-05-01", "2026-05-02", "2026-05-04")
    )
    result = wrapped(classroom("a", lessons=(*presences(7), *faltas)))

    assert result.persona is Persona.ESTRATEGISTA


def test_quem_passa_por_muitos_departamentos_tem_passaporte_carimbado():
    result = wrapped(
        *(classroom(unit, unit=unit) for unit in ("IE", "IF", "IQ", "FCTE"))
    )

    assert result.persona is Persona.EXPLORADOR


def test_carga_perto_da_maxima_nos_dois_semestres_e_maratona():
    result = wrapped(
        classroom("a", semester="2026.1", hours=400),
        classroom("b", semester="2026.2", hours=400),
        max_workload=480,
    )

    assert result.persona is Persona.MARATONA


def test_sem_destaque_o_ritmo_e_constante():
    assert wrapped(classroom("a")).persona is Persona.CONSTANTE


def test_conta_o_ano_na_unb_a_partir_do_ingresso():
    assert wrapped(entry_semester="2026.1").campus_year == 1
    assert wrapped(entry_semester="2023.2").campus_year == 4
    assert wrapped(entry_semester=None).campus_year is None
    assert wrapped(entry_semester="2027.1").campus_year is None
