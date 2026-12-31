from datetime import date, datetime
from uuid import uuid4

import pytest
from sigaa_client import StatisticsShare, StudentSituation
from sqlalchemy.orm import undefer

from api.db.models import Classroom as ClassroomModel
from api.modules.classrooms.repository import ClassroomRepository

from .helpers import (
    AGORA,
    CREDENCIAIS,
    NO_CACHE,
    _login,
    _salvar_turmas,
    _turma,
    _vinculos,
)


async def test_estatisticas_substituem_as_anteriores(
    async_database, usuarios, id_da_turma
):
    await _salvar_turmas(async_database, usuarios[0], [_turma("AAA")])
    classroom_id = (await _vinculos(async_database, usuarios[0]))[0].classroom_id

    for shares in (
        [StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=100)],
        [
            StatisticsShare(situation=StudentSituation.APROVADO, percentage=90),
            StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=10),
        ],
    ):
        async with async_database() as session:
            await ClassroomRepository(session).save_statistics(
                classroom_id, shares, AGORA
            )
            await session.commit()

    async with async_database() as session:
        classroom = await session.get_one(
            ClassroomModel, classroom_id, options=[undefer(ClassroomModel.statistics)]
        )
    assert sorted((s["situation"], s["percentage"]) for s in classroom.statistics) == [
        ("aprovado", 90),
        ("matriculado", 10),
    ]
    assert classroom.statistics_synced_at is not None

    async with async_database() as session:
        await ClassroomRepository(session).save_statistics(classroom_id, [], AGORA)
        await session.commit()
        classroom = await session.get_one(
            ClassroomModel, classroom_id, options=[undefer(ClassroomModel.statistics)]
        )
        assert classroom.statistics == []


def test_estatisticas_da_turma_saem_do_cache_do_login(
    client, sigaa, turmas, id_da_turma
):
    _login(client)
    chamadas = turmas.classrooms.get_classroom_statistics.await_count
    response = client.get(f"/classrooms/{id_da_turma('BBB')}/statistics")
    assert response.status_code == 200
    assert response.json() == [
        {"situation": "matriculado", "percentage": 10},
        {"situation": "aprovado", "percentage": 90},
    ]
    assert turmas.classrooms.get_classroom_statistics.await_count == chamadas


def test_estatisticas_sem_cache_buscam_apenas_a_turma_pedida(
    client, turmas, cookies, id_da_turma
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.get("/classrooms")
    response = client.get(f"/classrooms/{id_da_turma('BBB')}/statistics")
    assert response.status_code == 200
    assert len(response.json()) == 2
    turmas.classrooms.get_classroom_statistics.assert_awaited_once_with("BBB")


def test_estatisticas_de_turma_alheia_retornam_404(client, turmas, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    assert client.get("/classrooms/ALHEIA/statistics").status_code == 404
    turmas.classrooms.get_classroom_statistics.assert_not_awaited()


@pytest.mark.parametrize("front_end_id", ["AAA", "BBB"])
def test_estatisticas_indisponiveis_retornam_lista_vazia(
    client, turmas, cookies, front_end_id, id_da_turma
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.get("/classrooms")
    turmas.classrooms.get_classroom_statistics.return_value = []
    response = client.get(f"/classrooms/{id_da_turma(front_end_id)}/statistics")
    assert response.status_code == 200
    assert response.json() == []


def test_estatisticas_exigem_autenticacao(api):
    assert api.get(f"/classrooms/{uuid4()}/statistics").status_code == 401


@pytest.fixture
def relogio(monkeypatch):
    from api import academic_calendar

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return academic_calendar.now().astimezone(tz)

    monkeypatch.setattr("api.modules.classrooms.service.datetime", Clock)
    monkeypatch.setattr("api.cache.datetime", Clock)


def test_fga0312_revalida_em_segundo_plano_e_corrige_o_grafico(
    client, turmas, id_da_turma, hoje, relogio
):
    hoje(datetime(2026, 10, 8, 22, 26))
    turmas.classrooms.list_classrooms.return_value = [
        _turma("MDS", "FGA0312", "2026.2"),
        _turma("NOVA", "FGA0312", "2027.1", current=True),
    ]
    consultar = turmas.classrooms.get_classroom_statistics
    consultar.return_value = (
        StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=92.5),
        StatisticsShare(situation=StudentSituation.TRANCADO, percentage=7.5),
    )
    _login(client)
    hoje(date(2026, 12, 30))
    consultar.reset_mock()
    consultar.return_value = (
        StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=0),
        StatisticsShare(situation=StudentSituation.TRANCADO, percentage=8.8),
        StatisticsShare(situation=StudentSituation.APROVADO, percentage=80),
        StatisticsShare(situation=StudentSituation.REPROVADO, percentage=11.3),
    )
    grafico = "/public/subjects/FGA0312/statistics?semester=2027.1&number=01"
    assert client.get(grafico).json()["overall"]["classrooms"] == 0
    url = f"/classrooms/{id_da_turma('MDS')}/statistics"
    assert client.get(url).json()[0]["percentage"] == 92.5
    consultar.assert_awaited_once_with("MDS")
    final = client.get(url).json()
    assert final[0]["percentage"] == 0
    assert client.get(grafico).json()["overall"]["shares"] == final
    consultar.assert_awaited_once()


@pytest.mark.parametrize(
    "semestre,coleta,matriculados,revalida",
    [
        ("2026.2", datetime(2026, 12, 29, 1), 10, False),
        ("2026.2", datetime(2026, 12, 28, 23), 10, True),
        ("2026.2", datetime(2026, 10, 8), 0, False),
        # 2026.1 terminou em 23/07. A tolerância termina à meia-noite de 23/08 em Brasília.
        ("2026.1", datetime(2026, 8, 22, 23, 59), 10, True),
        ("2026.1", datetime(2026, 8, 23), 10, False),
        ("2024.2", datetime(2026, 10, 8), 10, False),
    ],
)
def test_login_revalida_apenas_parciais_vencidas(
    client, turmas, hoje, relogio, semestre, coleta, matriculados, revalida
):
    hoje(coleta)
    turmas.classrooms.list_classrooms.return_value = [
        _turma("ENCERRADA", semester=semestre)
    ]
    consultar = turmas.classrooms.get_classroom_statistics
    consultar.return_value = [
        StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=matriculados)
    ]
    _login(client)
    consultar.assert_awaited_once_with("ENCERRADA")
    consultar.reset_mock()
    hoje(date(2026, 12, 30))
    _login(client)
    assert consultar.await_count == int(revalida)


def test_fim_da_tolerancia_revalida_mesmo_antes_de_24h(
    client, turmas, cookies, hoje, id_da_turma, relogio
):
    hoje(datetime(2027, 1, 18, 23, 59))
    turmas.classrooms.list_classrooms.return_value = [_turma("ENCERRADA")]
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.get("/classrooms")
    url = f"/classrooms/{id_da_turma('ENCERRADA')}/statistics"
    consultar = turmas.classrooms.get_classroom_statistics
    assert client.get(url).status_code == 200
    consultar.reset_mock()
    hoje(date(2027, 1, 19))
    assert client.get(url).status_code == 200
    consultar.assert_awaited_once_with("ENCERRADA")
    hoje(date(2027, 1, 21))
    assert client.get(url).status_code == 200
    consultar.assert_awaited_once_with("ENCERRADA")


@pytest.mark.parametrize("matriculados", [0, 10])
def test_no_cache_revalida_ate_estatisticas_definitivas(
    client, turmas, cookies, id_da_turma, matriculados, hoje
):
    hoje(date(2026, 12, 30))
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.get("/classrooms")
    url = f"/classrooms/{id_da_turma('BBB')}/statistics"
    consultar = turmas.classrooms.get_classroom_statistics
    consultar.return_value = [
        StatisticsShare(situation=StudentSituation.MATRICULADO, percentage=matriculados)
    ]
    assert client.get(url).json()[0]["percentage"] == matriculados
    consultar.return_value = [
        StatisticsShare(situation=StudentSituation.APROVADO, percentage=100)
    ]
    assert client.get(url).json()[0]["percentage"] == matriculados
    consultar.assert_awaited_once_with("BBB")
    assert client.get(url, headers=NO_CACHE).json() == [
        {"situation": "aprovado", "percentage": 100}
    ]
    assert consultar.await_count == 2
