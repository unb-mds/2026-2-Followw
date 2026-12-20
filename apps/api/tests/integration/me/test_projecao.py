from datetime import timedelta

import pytest
from sigaa_client import Classroom as SigaaClassroom
from sigaa_client import (
    ClassroomGrade,
    Grade,
)
from sigaa_client import Subject as SigaaSubject

from api.db.enums import ClassroomRole, ClassroomStatus, CompletedSubjectStatus
from api.db.models import Curriculum, CurriculumEquivalence, UserCompletedSubject

from ..recommendations.helpers import NOW, Scenario
from .helpers import CREDENCIAIS


@pytest.fixture
def aluno(client, database, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    scene = Scenario(database, client)
    scene.user(
        integralization=50,
        transcript_synced_at=NOW,
        workload={
            "total": 1000,
            "pending_mandatory": 300,
            "pending_optional": 100,
            "pending_complementary": 100,
        },
    )
    with database.begin() as session:
        matrix = session.get(Curriculum, scene.matrix)
        matrix.elective_max_workload = 360
        matrix.optional_min_workload = 200
    scene.subject("OBR", kind="required", period=1, equivalences=[["A", "B"]])
    scene.subject("OPT", equivalences=[["A"]])
    scene.subject(
        "COMP", kind="complementary", period=None, hours=30, equivalences=[["C"]]
    )
    scene.subject("ELET", kind=None)
    return scene


def projecao(aluno):
    response = aluno.client.get("/me")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["integralization"] == 50
    assert data["workload"]["pending_optional"] == 100
    return data["workload_projection"]


@pytest.mark.parametrize(("usadas", "ganho"), [(0, 60), (330, 30), (360, 0), (420, 0)])
def test_limita_eletivas_ao_saldo_da_matriz_vinculada(aluno, usadas, ganho):
    outra = aluno.curriculum(valid_from="2025.1")
    with aluno.db.begin() as session:
        session.get(Curriculum, outra).elective_max_workload = 15
    if usadas:
        aluno.subject("ANT", kind=None, hours=usadas)
        aluno.history("ANT", grade=Grade.MM)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno) == {"mandatory": 0, "optional": ganho, "complementary": 0}


def test_so_eletivas_concluidas_reduzem_o_teto_eletivo(aluno):
    aluno.subject("OBR2", kind="required", period=2, hours=600)
    aluno.subject("OPT2", hours=480)
    aluno.subject("ANT", kind=None, hours=330)
    for code in ("OBR2", "OPT2", "ANT"):
        aluno.history(code, grade=Grade.MM)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno)["optional"] == 30


@pytest.mark.parametrize(
    ("sincronizada_em", "antes"), [(None, 0), (NOW - timedelta(days=2), 60)]
)
def test_perfil_revalida_mencoes_em_segundo_plano(
    aluno, stub_sigaa, fila, sincronizada_em, antes
):
    aluno.user(grades_synced_at=sincronizada_em)
    aluno.subject("ANT", kind=None, hours=330)
    aluno.history("ANT")
    aluno.history("ELET", enrolled=True)
    stub_sigaa.classrooms.list_grades.return_value = [
        ClassroomGrade(subject_code="ANT", semester="2026.1", grade=Grade.MM)
    ]

    assert projecao(aluno)["optional"] == antes
    assert any(step.task == "sync_grades" for job in fila.jobs for step in job.steps)
    assert projecao(aluno)["optional"] == 30
    stub_sigaa.classrooms.list_grades.assert_awaited_once()


@pytest.mark.parametrize(
    ("sincronizada_em", "com_turma_atual"),
    [(NOW, True), (NOW - timedelta(days=2), False)],
    ids=["mencoes-frescas", "sem-turmas-atuais"],
)
def test_perfil_nao_revalida_mencoes_sem_necessidade(
    aluno, stub_sigaa, fila, sincronizada_em, com_turma_atual
):
    aluno.user(grades_synced_at=sincronizada_em)
    if com_turma_atual:
        aluno.history("ELET", enrolled=True)

    projecao(aluno)

    assert not any(
        step.task == "sync_grades" for job in fila.jobs for step in job.steps
    )
    stub_sigaa.classrooms.list_grades.assert_not_awaited()


@pytest.mark.parametrize(
    ("sincronizada_em", "antes"),
    [
        (None, None),
        (NOW - timedelta(days=4), {"mandatory": 0, "optional": 0, "complementary": 0}),
    ],
    ids=["turmas-ausentes", "turmas-vencidas"],
)
def test_perfil_revalida_turmas_em_segundo_plano(
    aluno, stub_sigaa, fila, sincronizada_em, antes
):
    aluno.user(classrooms_synced_at=sincronizada_em)
    stub_sigaa.classrooms.list_classrooms.return_value = [
        SigaaClassroom(
            id="fe-obr",
            number="01",
            semester="2026.2",
            current=True,
            subject=SigaaSubject(code="OBR", name="Obrigatória", hours=60),
        )
    ]

    assert projecao(aluno) == antes
    assert any(
        step.task == "sync_classrooms" for job in fila.jobs for step in job.steps
    )
    assert projecao(aluno) == {"mandatory": 60, "optional": 0, "complementary": 0}
    stub_sigaa.classrooms.list_classrooms.assert_awaited_once()


def test_perfil_nao_revalida_turmas_frescas(aluno, stub_sigaa, fila):
    projecao(aluno)

    assert not any(
        step.task == "sync_classrooms" for job in fila.jobs for step in job.steps
    )
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()


def test_no_cache_que_remove_projecao_nao_agenda_revalidacao_de_turmas_ou_mencoes(
    aluno, stub_sigaa, fila
):
    aluno.user(
        classrooms_synced_at=NOW - timedelta(days=4),
        grades_synced_at=NOW - timedelta(days=2),
    )
    aluno.history("ELET", enrolled=True)

    response = aluno.client.get("/me", headers={"Cache-Control": "no-cache"})

    assert response.status_code == 200, response.text
    assert response.json()["workload_projection"] is None
    assert not any(
        step.task in ("sync_classrooms", "sync_grades")
        for job in fila.jobs
        for step in job.steps
    )
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()
    stub_sigaa.classrooms.list_grades.assert_not_awaited()


def test_trocar_a_matriz_altera_o_teto_aplicado(aluno):
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno)["optional"] == 60
    outra = aluno.curriculum()
    aluno.component("OBR", matrix=outra)
    with aluno.db.begin() as session:
        session.get(Curriculum, outra).elective_max_workload = 15
    aluno.user(curriculum_id=outra)
    assert projecao(aluno)["optional"] == 15


def test_reserva_as_optativas_e_desconta_cump_e_aprovacao_uma_unica_vez(aluno):
    aluno.subject("ANT", kind=None, hours=300)
    aluno.history("ANT", grade=Grade.SS)
    with aluno.db.begin() as session:
        session.add(
            UserCompletedSubject(
                user_id=aluno.user_id,
                subject_code="ANT",
                status=CompletedSubjectStatus.CUMP,
            )
        )
    aluno.history("ELET", enrolled=True)
    aluno.history("OPT", enrolled=True)
    assert projecao(aluno)["optional"] == 100


@pytest.mark.parametrize(
    ("usadas", "outra_eletiva", "opcionais", "obrigatorias"),
    [
        (300, False, 0, 30),
        (330, False, 0, 30),
        (360, False, 0, 60),
        (300, True, 30, 60),
        (330, True, 0, 60),
        (360, True, 0, 60),
    ],
)
def test_equivalencia_mista_so_projeta_a_parte_nova(
    aluno, usadas, outra_eletiva, opcionais, obrigatorias
):
    aluno.subject("ANT", kind=None, hours=usadas)
    aluno.history("ANT", grade=Grade.MS)
    aluno.subject("B", kind=None, hours=30)
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).optional_min_workload = (
            min(360, usadas + 30) + 100
        )
        session.add(
            UserCompletedSubject(
                user_id=aluno.user_id,
                subject_code="B",
                status=CompletedSubjectStatus.CUMP,
            )
        )
    aluno.subject("A", kind=None, hours=30)
    aluno.history("A", enrolled=True)
    if outra_eletiva:
        aluno.history("ELET", enrolled=True)
    assert projecao(aluno) == {
        "mandatory": obrigatorias,
        "optional": opcionais,
        "complementary": 0,
    }


def test_dispensa_nao_consome_teto_eletivo_nem_completa_equivalencia(aluno):
    aluno.subject("ANT", kind=None, hours=360)
    aluno.subject("B", kind=None, hours=30)
    with aluno.db.begin() as session:
        session.add_all(
            [
                UserCompletedSubject(
                    user_id=aluno.user_id,
                    subject_code="ANT",
                    status=CompletedSubjectStatus.DISP,
                ),
                UserCompletedSubject(
                    user_id=aluno.user_id,
                    subject_code="B",
                    status=CompletedSubjectStatus.DISP,
                ),
            ]
        )
    aluno.subject("A", kind=None, hours=30)
    aluno.history("A", enrolled=True)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno) == {"mandatory": 0, "optional": 100, "complementary": 0}


def test_equivalencia_optativa_independe_do_teto_eletivo(aluno):
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 0
    aluno.subject("A", kind=None)
    aluno.history("A", enrolled=True)
    assert projecao(aluno)["optional"] == 60


def test_limita_cada_categoria_sem_transferir_o_excedente(aluno):
    aluno.subject("OBR2", kind="required", period=2, hours=360)
    aluno.subject("OPT2", hours=120)
    for code in ("OBR2", "OPT2", "ELET"):
        aluno.history(code, enrolled=True)
    assert projecao(aluno) == {"mandatory": 300, "optional": 100, "complementary": 0}


def test_nao_projeta_uma_eletiva_ja_aprovada(aluno):
    aluno.history("ELET", grade=Grade.MM)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno)["optional"] == 0


def test_reprovacao_com_mencao_lancada_nao_e_uma_turma_em_andamento(aluno):
    aluno.history("ELET", enrolled=True, grade=Grade.MI)
    assert projecao(aluno)["optional"] == 0


def test_aprovacao_fora_de_semestre_valido_nao_reduz_o_saldo_eletivo(aluno):
    aluno.subject("ANT", kind=None, hours=360)
    aluno.history("ANT", term="invalido", grade=Grade.SS)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno)["optional"] == 60


def test_optativa_que_completa_grupo_obrigatorio_so_conta_na_categoria_de_destino(
    aluno,
):
    aluno.subject("A", kind="optional", hours=30)
    aluno.subject("B", kind=None, hours=30)
    aluno.history("B", grade=Grade.MM)
    aluno.history("A", enrolled=True)
    assert projecao(aluno) == {"mandatory": 30, "optional": 0, "complementary": 0}


@pytest.mark.parametrize("codigo", ["COMP", "C"])
def test_complementar_direta_ou_equivalente_segue_a_categoria_da_matriz(aluno, codigo):
    aluno.subject("C", kind=None, hours=30)
    aluno.history(codigo, enrolled=True)
    assert projecao(aluno) == {"mandatory": 0, "optional": 0, "complementary": 30}

    outra = aluno.curriculum()
    aluno.component("COMP", kind="optional", period=0, matrix=outra)
    aluno.user(curriculum_id=outra)
    assert projecao(aluno) == {"mandatory": 0, "optional": 30, "complementary": 0}


def test_grupo_completo_tem_prioridade_e_nao_se_repete_em_outra_categoria(aluno):
    for code in ("A", "B", "C"):
        aluno.subject(code, kind=None, hours=30)
        aluno.history(code, enrolled=True)
    assert projecao(aluno) == {"mandatory": 60, "optional": 0, "complementary": 30}


def test_equivalencia_concluida_nao_gasta_teto_nem_volta_a_ser_projetada(aluno):
    aluno.subject("A", kind=None, hours=60)
    aluno.history("A", grade=Grade.SS)
    aluno.history("OPT", enrolled=True)
    assert projecao(aluno)["optional"] == 0
    aluno.history("ELET", enrolled=True)
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 60
    assert projecao(aluno)["optional"] == 60


@pytest.mark.parametrize("ausente", ["historico", "mencoes", "teto", "carga"])
def test_sem_saldo_confiavel_preserva_obrigatorias_e_optativas(
    aluno, ausente, stub_sigaa
):
    if ausente == "historico":
        aluno.user(transcript_synced_at=None)
    elif ausente == "mencoes":
        aluno.user(grades_synced_at=None)
    elif ausente == "teto":
        with aluno.db.begin() as session:
            session.get(Curriculum, aluno.matrix).elective_max_workload = None
    else:
        aluno.subject("ANT", kind=None, hours=None)
        aluno.history("ANT", grade=Grade.SS)
    for code in ("OBR", "OPT", "ELET"):
        aluno.history(code, enrolled=True)
    assert projecao(aluno) == {"mandatory": 60, "optional": 60, "complementary": 0}


def test_so_conta_uma_vez_as_turmas_atuais_do_aluno_com_carga_valida(aluno):
    aluno.history("OBR", enrolled=True)
    aluno.history("OBR", enrolled=True)
    aluno.history("OPT", enrolled=True, role=ClassroomRole.MONITOR)
    aluno.history("ELET", enrolled=True, own=False)
    aluno.history("ELET", enrolled=True, status=ClassroomStatus.TRANCADO)
    aluno.history("ELET", enrolled=True, status=ClassroomStatus.PENDING_ENROLLMENT)
    aluno.history("ELET", enrolled=True, status=ClassroomStatus.DENIED)
    aluno.history("ELET", status=ClassroomStatus.CURSANDO)
    aluno.subject("SEM", kind=None, hours=None)
    aluno.history("SEM", enrolled=True)
    assert projecao(aluno) == {"mandatory": 60, "optional": 0, "complementary": 0}


def test_dispensa_impede_projetar_a_mesma_obrigatoria_por_equivalencia(aluno):
    aluno.subject("DEST", kind="required", period=2, equivalences=[["ELET"]])
    aluno.subject("SEGUNDA", kind="required", period=3, equivalences=[["DEST", "ELET"]])
    with aluno.db.begin() as session:
        session.add(
            UserCompletedSubject(
                user_id=aluno.user_id,
                subject_code="DEST",
                status=CompletedSubjectStatus.DISP,
            )
        )
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno)["mandatory"] == 0


def test_turma_ativa_aguarda_consolidacao_apos_fim_das_aulas(aluno, monkeypatch):
    aluno.history("OBR", enrolled=True, status=ClassroomStatus.CONCLUIDO)
    for closed in (False, True):
        monkeypatch.setattr(
            "api.modules.me.subjects_repository.grades_closed",
            lambda _, closed=closed: closed,
        )
        assert projecao(aluno)["mandatory"] == (0 if closed else 60)


def test_equivalencia_mista_usa_carga_do_destino_descontando_o_que_ja_contou(aluno):
    aluno.subject("X", kind=None, hours=60)
    aluno.subject("Y", kind=None, hours=60)
    aluno.subject(
        "DEST", kind="required", period=3, hours=150, equivalences=[["X", "Y"]]
    )
    aluno.history("X", grade=Grade.MM)
    aluno.history("Y", enrolled=True)
    assert projecao(aluno)["mandatory"] == 90


@pytest.mark.parametrize(
    ("inversa", "horas", "ganho"),
    [("geral", 90, 90), ("específica", 90, 90), (None, 90, 30), ("geral", 60, 30)],
)
def test_perfil_e_fluxograma_so_desmembram_grupo_reciproco_com_mesma_carga(
    aluno, inversa, horas, ganho
):
    aluno.subject(
        "CIC",
        kind=None,
        hours=horas,
        equivalences=[["PRA", "TEO"]] if inversa == "geral" else None,
    )
    if inversa == "específica":
        with aluno.db.begin() as session:
            session.add(
                CurriculumEquivalence(
                    curriculum_id=aluno.matrix,
                    subject_code="CIC",
                    equivalences=[["PRA", "TEO"]],
                )
            )
    for code, h in (("PRA", 30), ("TEO", 60)):
        aluno.subject(code, kind="required", period=3, hours=h, equivalences=[["CIC"]])
    aluno.history("CIC", enrolled=True)
    assert projecao(aluno)["mandatory"] == ganho
    data = aluno.client.get(
        f"/public/courses/{aluno.course_id}/curriculum",
        params={"entry_semester": "2026.1"},
    ).json()
    assert data.get("equivalence_splits", {}) == (
        {"CIC": ["PRA", "TEO"]} if ganho == 90 else {}
    )


def test_projecao_considera_equivalencia_especifica_apenas_da_matriz_do_aluno(aluno):
    outra = aluno.curriculum(code="200/1", valid_from="2025.1")
    aluno.subject("ESP", kind=None, hours=60)
    aluno.subject("OUTRA", kind=None, hours=60)
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 60
        session.add_all(
            [
                CurriculumEquivalence(
                    curriculum_id=aluno.matrix,
                    subject_code="OBR",
                    equivalences=[["ESP"]],
                ),
                CurriculumEquivalence(
                    curriculum_id=outra,
                    subject_code="OPT",
                    equivalences=[["OUTRA"]],
                ),
            ]
        )
    # Em curso, ESP conta como obrigatória (OBR) e não consome o teto eletivo.
    aluno.history("ESP", enrolled=True)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno) == {"mandatory": 60, "optional": 60, "complementary": 0}

    # Equivalência específica de outra matriz não conta como optativa fora do teto.
    aluno.history("OUTRA", grade=Grade.MM)
    assert projecao(aluno) == {"mandatory": 60, "optional": 0, "complementary": 0}
