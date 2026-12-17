import logging

from sigaa_client import SigaaError

from api.db.models import User
from api.sync.queue import claim, finish

from .helpers import CREDENCIAIS, LOGIN, PERFIL, _envelhecer, _rodar, _telas


def test_job_repetido_em_quatro_minutos_nao_roda(client, stub_sigaa, fila, redis):
    _rodar(client, fila, PERFIL)
    _rodar(client, fila, PERFIL)

    stub_sigaa.profile.get_profile.assert_awaited_once()
    [chave] = redis.dados.keys()
    assert 230 < redis.dados.ttl(chave) <= 240
    # A chave não revela a matrícula.
    assert CREDENCIAIS.registration not in chave


def test_logins_seguidos_sincronizam_a_conta_uma_vez(client, conta, database, redis):
    client.post("/auth/sigaa", json=LOGIN)
    _envelhecer(database, User.profile_synced_at, hours=13)

    client.post("/auth/sigaa", json=LOGIN)

    # O segundo login agenda o mesmo job da conta, que já rodou há pouco.
    assert conta.profile.get_profile.await_count == 1


def test_retentativa_nao_cai_na_deduplicacao_da_primeira(
    client, turma, fila, redis, id_da_turma
):
    turma.classrooms.list_classroom_members.side_effect = SigaaError("fora do ar")

    _rodar(client, fila, _telas(id_da_turma("AAA")))

    assert turma.classrooms.list_classroom_members.await_count == 2
    assert len(redis.dados.keys()) == 2


def test_job_forcado_ignora_deduplicacao_e_renova_reserva(
    client, turma, fila, redis, id_da_turma
):
    job = _telas(id_da_turma("AAA"))
    fetch = turma.classrooms.list_classroom_members
    fetch.side_effect = SigaaError("fora do ar")

    _rodar(client, fila, job)
    _rodar(client, fila, job)
    assert fetch.await_count == 2

    fetch.side_effect = None
    _rodar(client, fila, job.model_copy(update={"force": True}))
    _rodar(client, fila, job)
    assert fetch.await_count == 3


async def test_job_forcado_nao_duplica_execucao_em_andamento(redis):
    forced = PERFIL.model_copy(update={"force": True})

    assert await claim(PERFIL) is True
    assert await claim(forced) is False

    await finish(PERFIL)
    assert await claim(forced) is True
    await finish(forced)


def test_redis_fora_nao_impede_o_job(client, stub_sigaa, fila, redis, caplog):
    redis.server.connected = False

    with caplog.at_level(logging.WARNING):
        _rodar(client, fila, PERFIL)

    stub_sigaa.profile.get_profile.assert_awaited_once()
    assert '"event": "queue.deduplication_unavailable"' in caplog.text
    assert CREDENCIAIS.registration not in caplog.text


def test_sem_redis_a_mesma_rodada_nao_repete_o_job(client, stub_sigaa, fila):
    _rodar(client, fila, PERFIL, PERFIL)

    stub_sigaa.profile.get_profile.assert_awaited_once()
