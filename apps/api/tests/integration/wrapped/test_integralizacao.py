import pytest
from sigaa_client import Grade

from api.db.enums import ClassroomRole, ClassroomStatus, CompletedSubjectStatus
from api.db.models import (
    Curriculum,
    TranscriptApproval,
    UserCompletedSubject,
)

from ..recommendations.helpers import Scenario


@pytest.fixture
def aluno(logado, conta, database):
    scene = Scenario(database, logado)
    scene.user(
        integralization=50,
        workload={
            "total": 300,
            "pending_mandatory": 90,
            "pending_optional": 0,
            "pending_complementary": 60,
        },
    )
    return scene


def test_turma_consolidada_fora_da_lista_ativa_ja_esta_na_integralizacao(aluno):
    aluno.subject("OBR", kind="required")
    aluno.history("OBR", grade=Grade.SS, status=ClassroomStatus.CURSANDO)

    resumo = aluno.client.get("/me/wrapped").json()

    assert resumo["course_progress"] == {"start": 30, "end": 50, "hours": 60}


def test_monitoria_nao_entra_na_projecao_nem_no_carregamento(aluno):
    aluno.subject("OBR", kind="required")
    aluno.history("OBR", enrolled=True, role=ClassroomRole.MONITOR)

    assert aluno.client.get("/me/wrapped/progress").json()["total"] == 0
    assert aluno.client.get("/me/wrapped").json()["course_progress"] is None


@pytest.mark.parametrize("codigo", ["COMP", "EQUIV"])
def test_complementar_direta_ou_equivalente_conta_como_no_perfil(aluno, codigo):
    aluno.subject("COMP", kind="complementary", equivalences=[["EQUIV"]])
    aluno.subject("EQUIV", kind=None)
    aluno.history(codigo, enrolled=True, term="2026.2")

    perfil = aluno.client.get("/me").json()
    resumo = aluno.client.get("/me/wrapped").json()

    assert perfil["workload_projection"]["complementary"] == 60
    assert resumo["course_progress"] == {"start": 50, "end": 70, "hours": 60}
    assert "foguete" in resumo["unlocked_personas"]


@pytest.mark.parametrize(
    "status", [CompletedSubjectStatus.CUMP, CompletedSubjectStatus.DISP]
)
def test_equivalencia_mista_so_soma_horas_novas_com_aproveitamento(aluno, status):
    aluno.subject("OBR", kind="required", equivalences=[["A", "B"]])
    aluno.subject("A", kind=None, hours=30)
    aluno.subject("B", kind=None, hours=30)
    with aluno.db.begin() as session:
        session.add(
            UserCompletedSubject(user_id=aluno.user_id, subject_code="A", status=status)
        )
    aluno.history("B", enrolled=True, term="2026.2")

    perfil = aluno.client.get("/me").json()
    resumo = aluno.client.get("/me/wrapped").json()

    aproveitada = status == CompletedSubjectStatus.CUMP
    assert perfil["workload_projection"]["mandatory"] == (30 if aproveitada else 0)
    assert resumo["course_progress"] == (
        {"start": 50, "end": 60, "hours": 30} if aproveitada else None
    )


@pytest.mark.parametrize(
    ("semestre", "horas", "saldo"),
    [("2025.2", 60, 30), ("2026.1", None, 0)],
)
def test_eletiva_respeita_o_saldo_apos_aprovacao(aluno, semestre, horas, saldo):
    aluno.user(
        workload={
            "total": 300,
            "pending_mandatory": 90,
            "pending_optional": 60,
            "pending_complementary": 0,
        }
    )
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 90
    aluno.subject("OBR", kind="required")
    aluno.subject("ANT", kind=None, hours=horas)
    aluno.subject("ELET", kind=None)
    aluno.history("ANT", grade=Grade.MM, term=semestre)
    aluno.history("ELET", enrolled=True, term="2026.2")

    perfil = aluno.client.get("/me").json()
    resumo = aluno.client.get("/me/wrapped").json()

    assert perfil["workload_projection"]["optional"] == saldo
    assert resumo["course_progress"] == (
        {"start": 50, "end": 60, "hours": 30} if saldo else None
    )
    assert "foguete" not in resumo["unlocked_personas"]


@pytest.mark.parametrize(("anteriores", "ganho"), [(120, 0), (90, 30), (0, 120)])
def test_limita_optativas_pelo_saldo_no_inicio_do_ano(aluno, anteriores, ganho):
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).optional_min_workload = 120
    if anteriores:
        aluno.subject("ANT", hours=anteriores)
        aluno.history("ANT", term="2025.2", grade=Grade.MM)
    aluno.subject("OPT", hours=120)
    aluno.history("OPT", grade=Grade.SS, enrolled=True)

    progress = aluno.client.get("/me/wrapped").json()["course_progress"]
    assert progress == (
        {"start": 50 - ganho / 3, "end": 50, "hours": ganho} if ganho else None
    )


def test_atividade_repetida_conta_por_ano_sem_duplicar_turma(aluno):
    aluno.subject("MON", kind=None, hours=30)
    aluno.subject("OBR", kind="required")
    aluno.history("MON", term="2026.1", grade=Grade.MM)
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 90
        for term in ("2025.2", "2026.1", "2026.2"):
            session.add(
                TranscriptApproval(
                    user_id=aluno.user_id, subject_code="MON", semester=term, hours=30
                )
            )

    assert aluno.client.get("/me/subjects").json()["MON"]["hours"] == 90
    assert aluno.client.get("/me/wrapped").json()["course_progress"] == {
        "start": 30,
        "end": 50,
        "hours": 60,
    }


@pytest.mark.parametrize("consolidada", [False, True])
def test_reclassificar_optativa_de_60h_em_obrigatoria_de_90h_so_acrescenta_30h(
    aluno, consolidada
):
    aluno.subject("EST0061", hours=60)
    aluno.subject("ECO0197", hours=60)
    aluno.subject(
        "EST0019",
        kind="required",
        period=1,
        hours=90,
        equivalences=[["EST0061", "ECO0197"]],
    )
    aluno.history("EST0061", grade=Grade.MM, term="2025.2")
    aluno.history(
        "ECO0197", grade=Grade.SS if consolidada else None, enrolled=True, term="2026.2"
    )
    with aluno.db.begin() as session:
        matrix = session.get(Curriculum, aluno.matrix)
        matrix.total_workload = 3000
        matrix.optional_min_workload = 1530
        matrix.complementary_min_workload = 0
        matrix.elective_max_workload = 360
    aluno.user(
        integralization=3 if consolidada else 2,
        workload={
            "total": 3000,
            "pending_mandatory": 1380 if consolidada else 1470,
            "pending_optional": 1530 if consolidada else 1470,
            "pending_complementary": 0,
        },
    )
    assert aluno.client.get("/me").json()["workload_projection"] == {
        "mandatory": 0 if consolidada else 30,
        "optional": 0,
        "complementary": 0,
    }
    assert aluno.client.get("/me/wrapped").json()["course_progress"] == {
        "start": 2,
        "end": 3,
        "hours": 30,
    }


@pytest.mark.parametrize("pdf_atualizado", [False, True])
def test_aprovacao_em_outro_semestre_entra_antes_da_atualizacao_do_pdf(
    aluno, pdf_atualizado
):
    aluno.subject("OBR", kind="required", period=1)
    aluno.subject("MON", kind=None, hours=30)
    aluno.subject("ELET", kind=None, hours=60)
    aluno.history("MON", term="2026.1", grade=Grade.MM)
    aluno.history("ELET", term="2026.2", enrolled=True)
    aluno.user(
        workload={
            "total": 300,
            "pending_mandatory": 90,
            "pending_optional": 60,
            "pending_complementary": 0,
        }
    )
    with aluno.db.begin() as session:
        session.get(Curriculum, aluno.matrix).elective_max_workload = 90
        for term in ["2025.2", "2026.1"] if pdf_atualizado else ["2025.2"]:
            session.add(
                TranscriptApproval(
                    user_id=aluno.user_id, subject_code="MON", semester=term, hours=30
                )
            )
    assert aluno.client.get("/me/subjects").json()["MON"]["hours"] == 60
    assert aluno.client.get("/me").json()["workload_projection"]["optional"] == 30
    assert aluno.client.get("/me/wrapped").json()["course_progress"] == {
        "start": 40,
        "end": 60,
        "hours": 60,
    }


def test_pdf_sem_semestre_nao_duplica_turma_aprovada(aluno):
    aluno.subject("MON", kind=None, hours=30)
    aluno.history("MON", term="2026.1", grade=Grade.MM)
    with aluno.db.begin() as session:
        session.add(
            TranscriptApproval(
                user_id=aluno.user_id, subject_code="MON", semester=None, hours=30
            )
        )
    assert aluno.client.get("/me/subjects").json()["MON"]["hours"] == 30


def test_reclassificacao_nao_desconta_ganho_complementar_independente(aluno):
    aluno.subject("A", hours=30)
    aluno.subject("B", hours=30)
    aluno.subject("OBR", kind="required", period=1, hours=60, equivalences=[["A", "B"]])
    aluno.subject("COMP", kind="complementary", period=None, hours=30)
    aluno.history("A", grade=Grade.MM, term="2025.2")
    aluno.history("B", enrolled=True)
    aluno.history("COMP", enrolled=True)
    assert aluno.client.get("/me").json()["workload_projection"] == {
        "mandatory": 30,
        "optional": 0,
        "complementary": 30,
    }
