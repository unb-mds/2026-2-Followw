import pytest
from sigaa_client import Grade

from api.db.enums import ClassroomRole, ClassroomStatus
from api.db.models import Curriculum, UserCompletedSubject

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
        session.add(UserCompletedSubject(user_id=aluno.user_id, subject_code="ANT"))
    aluno.history("ELET", enrolled=True)
    aluno.history("OPT", enrolled=True)
    assert projecao(aluno)["optional"] == 100


@pytest.mark.parametrize(("usadas", "opcionais"), [(300, 30), (330, 0), (360, 0)])
def test_equivalencia_mista_so_projeta_a_parte_nova(aluno, usadas, opcionais):
    aluno.subject("ANT", kind=None, hours=usadas)
    aluno.history("ANT", grade=Grade.MS)
    aluno.subject("B", kind=None, hours=30)
    with aluno.db.begin() as session:
        session.add(UserCompletedSubject(user_id=aluno.user_id, subject_code="B"))
    aluno.subject("A", kind=None, hours=30)
    aluno.history("A", enrolled=True)
    aluno.history("ELET", enrolled=True)
    assert projecao(aluno) == {
        "mandatory": 30,
        "optional": opcionais,
        "complementary": 0,
    }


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
def test_sem_saldo_confiavel_preserva_obrigatorias_e_optativas(aluno, ausente):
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
