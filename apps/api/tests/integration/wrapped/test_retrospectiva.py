from sqlalchemy import update

from api.db.enums import ClassroomStatus
from api.db.models import ClassroomParticipant

from .helpers import ATUAL, PASSADA, TRANCADA


def test_turmas_passadas_contam_colegas_frequencia_e_posts(logado, conta):
    response = logado.get("/me/wrapped")

    assert response.status_code == 200
    body = response.json()
    assert body["year"] == 2026
    assert body["subjects"]["semesters"] == ["2026.1", "2026.2"]
    assert body["classmates"]["total"] == 2
    assert [
        (person["name"], person["classrooms"]) for person in body["classmates"]["top"]
    ] == [("EDUARDO", 2), ("ANA", 1)]
    assert (body["attendance"]["presences"], body["attendance"]["absences"]) == (2, 4)
    assert body["posts"]["news"] == 2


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


def test_ano_sem_turmas_tem_retrospectiva_vazia(logado, conta):
    body = logado.get("/me/wrapped", params={"year": 2024}).json()

    assert body["subjects"]["count"] == 0
    assert body["attendance"] is None
    assert body["persona"] == "constante"


def test_ano_invalido_e_recusado(logado, conta):
    assert logado.get("/me/wrapped", params={"year": 1900}).status_code == 422


def test_sem_sessao_retorna_401(client):
    assert client.get("/me/wrapped").status_code == 401
