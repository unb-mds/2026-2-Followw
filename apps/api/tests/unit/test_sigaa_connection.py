import asyncio
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import pytest
from sigaa_client import Credentials

from api.cache import NO_DIRECTIVES, Freshness
from api.sigaa import SigaaConnection, sigaa_session_lock
from api.sync import get_optional_sync, get_sync
from api.sync.engine import Cached, Sync

CREDENCIAIS = Credentials(registration="251000000", password="senha123")


@pytest.mark.parametrize("dependencia", [get_sync, get_optional_sync])
@pytest.mark.parametrize("erro", [ValueError, asyncio.CancelledError])
async def test_sync_libera_sessao_antes_do_fechamento_em_falha(
    monkeypatch, dependencia, erro
):
    monkeypatch.setattr("api.sigaa.SigaaClient", lambda **_: AsyncMock())
    conexao = SigaaConnection(CREDENCIAIS, "sessao")
    lock = sigaa_session_lock("sessao")
    fila = AsyncMock()
    try:
        with pytest.raises(erro):
            async with asynccontextmanager(dependencia)(
                Mock(), conexao, NO_DIRECTIVES, fila
            ) as sync:
                await sync.client()
                assert lock.locked()
                raise erro()
        assert not lock.locked()
        fila.enqueue.assert_not_awaited()
    finally:
        await conexao.aclose()


@pytest.mark.parametrize("mesma_sessao", [True, False])
async def test_so_uma_conexao_pode_usar_a_mesma_sessao(monkeypatch, mesma_sessao):
    monkeypatch.setattr("api.sigaa.SigaaClient", lambda **_: AsyncMock())
    primeira = SigaaConnection(CREDENCIAIS, "sessao")
    segunda = SigaaConnection(CREDENCIAIS, "sessao" if mesma_sessao else "outra")
    iniciou = asyncio.Event()
    abriu = asyncio.Event()

    async def abrir_segunda():
        iniciou.set()
        await segunda.client()
        abriu.set()

    await primeira.client()
    pendente = asyncio.create_task(abrir_segunda())
    try:
        await iniciou.wait()
        assert abriu.is_set() is not mesma_sessao
        await primeira.aclose()
        await asyncio.wait_for(pendente, timeout=1)
        assert abriu.is_set()
    finally:
        await primeira.aclose()
        pendente.cancel()
        await asyncio.gather(pendente, return_exceptions=True)
        await segunda.aclose()


async def test_falha_ao_fechar_libera_a_sessao(monkeypatch):
    cliente = AsyncMock()
    cliente.aclose.side_effect = RuntimeError("falha no transporte")
    monkeypatch.setattr("api.sigaa.SigaaClient", lambda **_: cliente)
    primeira = SigaaConnection(CREDENCIAIS, "sessao")
    await primeira.client()
    with pytest.raises(RuntimeError, match="falha no transporte"):
        await primeira.aclose()

    cliente.aclose.side_effect = None
    segunda = SigaaConnection(CREDENCIAIS, "sessao")
    try:
        await asyncio.wait_for(segunda.client(), timeout=1)
    finally:
        await segunda.aclose()


async def test_cache_quente_responde_enquanto_a_sessao_do_sigaa_esta_ocupada(
    monkeypatch,
):
    criar_cliente = Mock(side_effect=lambda **_: AsyncMock())
    monkeypatch.setattr("api.sigaa.SigaaClient", criar_cliente)
    ocupada = SigaaConnection(CREDENCIAIS, "sessao")
    consulta = SigaaConnection(CREDENCIAIS, "sessao")
    banco = Mock()
    banco.read = AsyncMock(
        return_value=Cached(["prova"], datetime.now(UTC), Freshness.FRESH)
    )
    sync = Sync(banco, consulta)
    await ocupada.client()
    try:
        resultado = await asyncio.wait_for(
            sync.resolve(AsyncMock(), None, AsyncMock()), timeout=1
        )
        assert resultado == ["prova"]
        assert criar_cliente.call_count == 1
    finally:
        await consulta.aclose()
        await ocupada.aclose()
