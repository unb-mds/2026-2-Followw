import logging

import pytest
from sigaa_client import SigaaError

from api.db.models import User
from api.modules.classrooms.frequency import sync_frequency
from api.modules.wrapped.warmup import sync_wrapped
from api.redis import redis_client
from api.sync.engine import Job, Step
from api.sync.queue import claim, finish

from .helpers import CREDENCIAIS, LOGIN, PERFIL, _envelhecer, _rodar, _telas


def test_job_repetido_em_trinta_segundos_nao_roda(client, stub_sigaa, fila, redis):
    _rodar(client, fila, PERFIL)
    _rodar(client, fila, PERFIL)

    stub_sigaa.profile.get_profile.assert_awaited_once()
    [chave] = redis.dados.keys()
    assert 20 < redis.dados.ttl(chave) <= 30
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


async def test_retentativa_ativa_bloqueia_nova_execucao_da_frequencia(redis):
    frequencia = Job(
        credentials=CREDENCIAIS, classroom_id="turma", steps=(Step.of(sync_frequency),)
    )
    retry = frequencia.model_copy(update={"attempt": 2})
    token = await claim(retry)
    assert token
    assert not await claim(frequencia)
    await finish(retry, token)
    assert await claim(frequencia.model_copy(update={"force": True}))


async def test_retentativa_bloqueada_por_execucao_ativa_nao_envenena_deduplicacao(
    redis,
):
    frequencia = Job(
        credentials=CREDENCIAIS, classroom_id="turma", steps=(Step.of(sync_frequency),)
    )
    retry = frequencia.model_copy(update={"attempt": 2})
    token = await claim(frequencia)
    assert token
    assert await claim(retry) is None
    await finish(frequencia, token)
    assert await claim(retry)


async def test_falha_ao_desfazer_chave_de_retentativa_bloqueada_nao_libera_duplicata(
    redis, monkeypatch
):
    frequencia = Job(
        credentials=CREDENCIAIS, classroom_id="turma", steps=(Step.of(sync_frequency),)
    )
    retry = frequencia.model_copy(update={"attempt": 2})
    token = await claim(frequencia)
    assert token
    cliente = redis_client()
    assert cliente is not None
    original = cliente.set

    async def desconectar_ao_tentar_ativa(name, *args, **kwargs):
        result = await original(name, *args, **kwargs)
        if name.endswith(":active") and not result:
            redis.server.connected = False
        return result

    monkeypatch.setattr(cliente, "set", desconectar_ao_tentar_ativa)
    assert await claim(retry) is None
    assert not redis.server.connected


async def test_retentativa_bloqueada_nao_apaga_deduplicacao_de_job_forcado_concorrente(
    redis, monkeypatch
):
    frequencia = Job(
        credentials=CREDENCIAIS, classroom_id="turma", steps=(Step.of(sync_frequency),)
    )
    retry = frequencia.model_copy(update={"attempt": 2})
    forced = retry.model_copy(update={"force": True})
    token = await claim(frequencia)
    assert token
    cliente = redis_client()
    assert cliente is not None
    original = cliente.set
    forced_token = None

    async def interceptar(name, *args, **kwargs):
        nonlocal forced_token
        if forced_token is None and name.endswith(":active"):
            await finish(frequencia, token)
            monkeypatch.setattr(cliente, "set", original)
            forced_token = await claim(forced)
        return await original(name, *args, **kwargs)

    monkeypatch.setattr(cliente, "set", interceptar)
    assert await claim(retry) is None
    assert forced_token
    await finish(forced, forced_token)
    assert await claim(retry) is None


async def test_retentativa_do_wrapped_nao_e_descartada_por_nova_primeira_tentativa(
    redis,
):
    wrapped = Job(
        credentials=CREDENCIAIS, classroom_id="turma", steps=(Step.of(sync_wrapped),)
    )
    primeira = await claim(wrapped)
    assert primeira
    await finish(wrapped, primeira)
    redis.dados.flushall()
    nova_primeira = await claim(wrapped)
    assert nova_primeira
    retry = wrapped.model_copy(update={"attempt": 2, "members_unavailable": True})
    assert await claim(retry)


async def test_job_expirado_nao_libera_reserva_do_sucessor(redis):
    antigo = await claim(PERFIL)
    [ativa] = redis.dados.keys("*:active")
    redis.dados.expire(ativa, 0)
    forcado = PERFIL.model_copy(update={"force": True})
    novo = await claim(forcado)
    assert antigo and novo
    await finish(PERFIL, antigo)
    assert not await claim(forcado)
    await finish(forcado, novo)
    assert await claim(forcado)


async def test_job_forcado_nao_duplica_execucao_em_andamento(redis):
    forced = PERFIL.model_copy(update={"force": True})

    token = await claim(PERFIL)
    assert token
    assert await claim(forced) is None

    await finish(PERFIL, token)
    assert await claim(forced)


@pytest.mark.parametrize("forcado", [False, True])
async def test_falha_apos_gravar_trava_permite_nova_tentativa_ao_terminar(
    redis, monkeypatch, forcado
):
    cliente = redis_client()
    assert cliente is not None
    original = cliente.set
    job = PERFIL.model_copy(update={"force": forcado})

    async def falhar(name, *args, **kwargs):
        ativa = name.endswith(":active")
        if forcado and not ativa:
            raise TimeoutError
        resultado = await original(name, *args, **kwargs)
        if ativa and not forcado:
            raise TimeoutError
        return resultado

    monkeypatch.setattr(cliente, "set", falhar)
    token = await claim(job)
    monkeypatch.setattr(cliente, "set", original)
    assert token is not None
    await finish(job, token)
    assert await claim(PERFIL.model_copy(update={"force": True}))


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
