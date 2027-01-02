from datetime import UTC, datetime

import pytest
from sigaa_client import ClassroomGrade, Grade
from sqlalchemy import select, update

from api.cookies import ACCESS_COOKIE_NAME
from api.db.models import User
from api.modules.classrooms.repository import ClassroomRepository

from .helpers import ANTIGA, ATUAL, NO_CACHE, _envelhecer


@pytest.fixture
def conta_em_dia(logado, conta, fila):
    conta.classrooms.list_classrooms.return_value = []
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    conta.reset()
    fila.jobs.clear()
    return conta


def test_refresh_considera_perfil_atualizado_durante_o_login(
    logado, conta_em_dia, database, async_database, fila
):
    _envelhecer(database, User.profile_synced_at, hours=13)
    logado.cookies.delete(ACCESS_COOKIE_NAME)

    async def autenticar():
        async with async_database.begin() as session:
            await session.execute(
                update(User).values(profile_synced_at=datetime.now(UTC))
            )
        return "app14~NOVO"

    conta_em_dia.authenticate.side_effect = autenticar
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    conta_em_dia.authenticate.assert_awaited_once()
    assert fila.jobs == []


def test_refresh_busca_mencao_de_turma_incluida_apos_o_relatorio(
    logado, conta, database, redis
):
    conta.classrooms.list_classrooms.return_value = [ATUAL]
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    redis.dados.flushall()
    conta.reset()
    _envelhecer(database, User.grades_synced_at, hours=25)
    conta.classrooms.list_grades.return_value = [
        ClassroomGrade(subject_code="FGA0158", semester="2025.2", grade=Grade.SS)
    ]
    assert logado.get("/me/subjects").status_code == 200
    conta.classrooms.list_grades.assert_awaited_once()
    conta.classrooms.list_classrooms.return_value = [ATUAL, ANTIGA]
    assert logado.get("/classrooms", headers=NO_CACHE).status_code == 200
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    assert conta.classrooms.list_grades.await_count == 2
    assert logado.get("/classrooms?semester=2025.2").json()[0]["grade"] == "SS"


def test_gravacao_de_turmas_reserva_a_conta_antes_de_alterar_vinculos(
    logado, conta_em_dia, async_database, monkeypatch
):
    salvar = ClassroomRepository.save_classroom_participants

    async def verificar_reserva(repo, user, *args, **kwargs):
        async with async_database() as concorrente:
            disponivel = (
                select(User.id)
                .where(User.id == user.id)
                .with_for_update(key_share=True, skip_locked=True)
            )
            assert await concorrente.scalar(disponivel) is None
        await salvar(repo, user, *args, **kwargs)

    monkeypatch.setattr(
        ClassroomRepository, "save_classroom_participants", verificar_reserva
    )
    conta_em_dia.classrooms.list_classrooms.return_value = [ATUAL]
    assert (
        logado.get("/classrooms", headers=NO_CACHE).json()[0]["subject"]["code"]
        == "FGA0146"
    )
