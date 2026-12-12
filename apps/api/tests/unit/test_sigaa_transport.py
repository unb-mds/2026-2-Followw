import httpx
from sigaa_client import SigaaPool

from api.sigaa_transport import close_sigaa_transport, sigaa_transport


async def test_clients_reaproveitam_o_mesmo_pool_no_loop(monkeypatch):
    fechados = []

    async def fechar(pool):
        fechados.append(pool)

    monkeypatch.setattr(SigaaPool, "aclose", fechar)
    primeiro, segundo = sigaa_transport(), sigaa_transport()

    async with httpx.AsyncClient(transport=primeiro):
        pass

    assert primeiro._pool is segundo._pool
    assert fechados == []


async def test_fechar_o_pool_faz_o_proximo_client_abrir_outro(monkeypatch):
    fechados = []

    async def fechar(pool):
        fechados.append(pool)

    monkeypatch.setattr(SigaaPool, "aclose", fechar)
    antes = sigaa_transport()
    await close_sigaa_transport()
    depois = sigaa_transport()

    assert fechados == [antes._pool]
    assert depois._pool is not antes._pool
