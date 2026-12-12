import asyncio

import pytest
import respx

from api.db.main import Database

LOGIN = {"registration": "251000000", "password": "senha123"}


def test_login_le_o_banco_enquanto_o_sigaa_confere_a_senha(client, sigaa, monkeypatch):
    leu = asyncio.Event()
    read = Database.read

    async def ler(self, query):
        leu.set()
        return await read(self, query)

    async def sigaa_que_espera_a_leitura(request):
        # Sem a leitura em paralelo, a validação do ticket esperaria à toa.
        if request.url.path == "/sigaa/login/cas":
            await asyncio.wait_for(leu.wait(), timeout=2)
        return sigaa(request)

    monkeypatch.setattr(Database, "read", ler)
    (route,) = respx.routes
    route.side_effect = sigaa_que_espera_a_leitura

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200


def test_senha_errada_cancela_a_leitura_do_banco_em_andamento(
    client, sigaa, monkeypatch
):
    cancelada = asyncio.Event()

    async def ler_para_sempre(self, query):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelada.set()
            raise

    monkeypatch.setattr(Database, "read", ler_para_sempre)
    sigaa.password = "outra"

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 401
    assert cancelada.is_set()


def test_erro_no_banco_cancela_o_login_em_andamento(client, sigaa, monkeypatch):
    cancelado, no_ticket = asyncio.Event(), asyncio.Event()

    async def banco_fora(self, query):
        await asyncio.wait_for(no_ticket.wait(), timeout=2)
        raise RuntimeError("banco fora do ar")

    async def sigaa_que_trava_no_ticket(request):
        if request.url.path == "/sigaa/login/cas":
            no_ticket.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                cancelado.set()
                raise
        return sigaa(request)

    monkeypatch.setattr(Database, "read", banco_fora)
    (route,) = respx.routes
    route.side_effect = sigaa_que_trava_no_ticket

    with pytest.raises(RuntimeError, match="banco fora"):
        client.post("/auth/sigaa", json=LOGIN)
    assert cancelado.is_set()
