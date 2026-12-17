from datetime import date
from unittest.mock import AsyncMock

from sigaa_client import ClassroomGrade, CurriculumWorkload, Grade
from sqlalchemy import update

from api.db.enums import ClassroomStatus
from api.db.models import ClassroomParticipant
from api.modules.classrooms.service import ClassroomService
from api.modules.recommendations.ranking import Component

from .helpers import ANTIGA, ATUAL, NUNCA_ABERTA, PASSADA, TRANCADA


def test_turmas_passadas_contam_colegas_e_frequencia(logado, conta):
    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    body = response.json()
    assert body["year"] == 2026
    assert body["subjects"]["semesters"] == ["2026.1", "2026.2"]
    assert body["classmates"]["total"] == 3
    assert [
        (person["name"], person["classrooms"]) for person in body["classmates"]["top"]
    ] == [("EDUARDO", 2), ("ANA", 1), ("CARLA", 1)]
    assert (body["attendance"]["presences"], body["attendance"]["absences"]) == (2, 4)
    assert "posts" not in body


def test_turma_consolidada_fora_da_lista_ativa_ja_esta_na_integralizacao(
    logado, conta, monkeypatch
):
    # O SIGAA tira a turma da lista ativa ao consolidar, mas a situação segue "cursando".
    turma = ATUAL.model_copy(update={"current": False})
    conta.classrooms.list_classrooms.return_value = [turma]
    conta.classrooms.list_grades.return_value = [
        ClassroomGrade(
            subject_code=turma.subject.code, semester="2026.2", grade=Grade.SS
        )
    ]
    perfil = conta.profile.get_profile.return_value
    conta.profile.get_profile.return_value = perfil.model_copy(
        update={
            "integralization": 33.3,
            "workload": CurriculumWorkload(
                total=300,
                pending_mandatory=200,
                pending_optional=0,
                pending_complementary=0,
            ),
        }
    )
    code = turma.subject.code
    monkeypatch.setattr(
        ClassroomService,
        "curriculum",
        AsyncMock(
            return_value={code: Component(subject_code=code, kind="required", period=1)}
        ),
    )

    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    assert response.json()["course_progress"] == {
        "start": 13.3,
        "end": 33.3,
        "hours": 60,
    }


def test_turma_trancada_fica_fora(logado, conta, database):
    conta.classrooms.list_classrooms.return_value = [ATUAL, PASSADA, TRANCADA]
    logado.get("/classrooms?semester=all")
    with database() as session:
        session.execute(
            update(ClassroomParticipant)
            .where(ClassroomParticipant.front_end_id == "HASH-TRANCADA")
            .values(status=ClassroomStatus.TRANCADO)
        )
        session.commit()

    body = logado.get("/me/wrapped").json()

    assert body["subjects"]["count"] == 2
    assert all(
        call.args != ("HASH-TRANCADA",)
        for call in conta.classrooms.list_classroom_members.await_args_list
    )


def test_ano_padrao_segue_2026_independente_da_data(logado, conta, hoje):
    hoje(date(2027, 2, 10))

    body = logado.get("/me/wrapped").json()

    assert body["year"] == 2026
    assert body["subjects"]["semesters"] == ["2026.1", "2026.2"]


def test_ano_sem_turmas_tem_retrospectiva_vazia(logado, conta):
    body = logado.get("/me/wrapped", params={"year": 2024}).json()

    assert body["subjects"]["count"] == 0
    assert body["attendance"] is None
    assert body["persona"] == "constante"


def test_ano_invalido_e_recusado(logado, conta):
    assert logado.get("/me/wrapped", params={"year": 1900}).status_code == 422


def test_sem_sessao_retorna_401(client):
    assert client.get("/me/wrapped").status_code == 401


def test_empate_nos_colegas_usa_as_turmas_antigas_ja_salvas(logado, conta):
    conta.classrooms.list_classrooms.return_value = [
        ATUAL,
        PASSADA,
        ANTIGA,
        NUNCA_ABERTA,
    ]
    turmas = logado.get("/classrooms?semester=all").json()
    antiga = next(turma for turma in turmas if turma["semester"] == "2025.2")
    logado.get(f"/classrooms/{antiga['id']}/members")
    conta.classrooms.list_classroom_members.reset_mock()

    body = logado.get("/me/wrapped").json()

    # CARLA divide a turma antiga com o usuário; a que nunca foi aberta não conta
    assert [person["name"] for person in body["classmates"]["top"]] == [
        "EDUARDO",
        "CARLA",
        "ANA",
    ]
    assert all(
        call.args[0] not in {"HASH-ANTIGA", "HASH-NUNCA-ABERTA"}
        for call in conta.classrooms.list_classroom_members.await_args_list
    )
