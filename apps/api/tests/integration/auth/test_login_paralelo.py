from unittest.mock import AsyncMock

import pytest

from api.db.main import Database

LOGIN = {"registration": "251000000", "password": "senha123"}


def test_login_le_o_cache_depois_de_validar_o_ticket(client, sigaa, monkeypatch):
    read = Database.read

    async def ler(self, query):
        assert sigaa.valid_tokens
        return await read(self, query)

    monkeypatch.setattr(Database, "read", ler)
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200


def test_senha_errada_nao_inicia_a_leitura_do_cache(client, sigaa, monkeypatch):
    ler = AsyncMock()
    monkeypatch.setattr(Database, "read", ler)
    sigaa.password = "outra"

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 401
    ler.assert_not_awaited()


def test_falha_no_banco_encerra_somente_a_nova_sessao(client, sigaa, monkeypatch, fila):
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    sessoes = sigaa.valid_tokens.copy()
    fila.jobs.clear()
    monkeypatch.setattr(
        Database, "read", AsyncMock(side_effect=RuntimeError("banco fora"))
    )

    with pytest.raises(RuntimeError, match="banco fora"):
        client.post("/auth/sigaa", json=LOGIN)
    assert sigaa.valid_tokens == sessoes

    with pytest.raises(RuntimeError, match="banco fora"):
        client.post("/auth/sigaa/refresh")
    assert sigaa.valid_tokens == sessoes
    assert not fila.jobs
