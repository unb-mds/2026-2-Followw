import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx

from sigaa_client import SigaaPool
from sigaa_client.config import CAS_BASE_URL, SIGAA_BASE_URL


async def test_fechar_client_nao_fecha_o_pool(monkeypatch):
    fechados = []

    async def fechar(transport):
        fechados.append(transport)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "aclose", fechar)
    pool = SigaaPool()

    async with httpx.AsyncClient(transport=pool.transport()):
        pass

    assert fechados == []

    await pool.aclose()
    assert len(fechados) == len(set(fechados)) == 2


async def test_cas_e_sigaa_usam_pools_separados_com_keepalive_proprio(monkeypatch):
    atendidos: dict[str, httpx.Limits] = {}

    def transporte(*, limits: httpx.Limits):
        def atender(request: httpx.Request):
            atendidos[request.url.host] = limits
            return httpx.Response(200)

        return httpx.MockTransport(atender)

    monkeypatch.setattr(httpx, "AsyncHTTPTransport", transporte)
    async with (
        SigaaPool() as pool,
        httpx.AsyncClient(transport=pool.transport()) as client,
    ):
        await client.get(f"{CAS_BASE_URL}/sso-server/login")
        await client.get(f"{SIGAA_BASE_URL}/sigaa/verPortalDiscente.do")
        await client.get("https://arquivos.unb.br/doc.pdf")

    assert atendidos["autenticacao.unb.br"] == httpx.Limits(
        max_connections=200, max_keepalive_connections=20, keepalive_expiry=3
    )
    assert atendidos["sigaa.unb.br"] == httpx.Limits(
        max_connections=200, max_keepalive_connections=20, keepalive_expiry=60
    )
    assert atendidos["arquivos.unb.br"] is atendidos["sigaa.unb.br"]


async def test_conexao_compartilhada_nao_mistura_cookies_das_sessoes():
    sessoes = {
        "ana": {"JSESSIONID": "ana"},
        "beto": {"JSESSIONID": "beto"},
        "publico": {},
    }
    async with _servidor() as (url, conexoes), SigaaPool() as pool:
        clients = {
            nome: httpx.AsyncClient(
                base_url=url, cookies=cookies, transport=pool.transport()
            )
            for nome, cookies in sessoes.items()
        }

        async def ler(nome: str) -> tuple[str, str]:
            return nome, (await clients[nome].get("/dados")).json()["cookie"]

        # Em sequência, a mesma conexão atende todas; depois, em paralelo.
        respostas = [await ler(nome) for nome in clients]
        respostas += await asyncio.gather(
            *(ler(nome) for _ in range(10) for nome in clients)
        )
        for client in clients.values():
            await client.aclose()

    esperado = {"ana": "JSESSIONID=ana", "beto": "JSESSIONID=beto", "publico": ""}
    assert all(cookie == esperado[nome] for nome, cookie in respostas)
    # Sem conexão atendendo sessões diferentes, o teste não provaria nada.
    assert any(len(set(cookies)) == 3 for cookies in conexoes.values())


@asynccontextmanager
async def _servidor() -> AsyncIterator[tuple[str, dict[int, list[str]]]]:
    """HTTP/1.1 com keep-alive que devolve o `Cookie` recebido."""
    conexoes: dict[int, list[str]] = {}

    async def atender(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        conexao = conexoes.setdefault(len(conexoes), [])
        while cabecalho := await reader.readuntil(b"\r\n\r\n"):
            linhas = cabecalho.decode().split("\r\n")
            campos = (linha.split(": ", 1) for linha in linhas[1:] if ": " in linha)
            cookie = next((v for k, v in campos if k.lower() == "cookie"), "")
            conexao.append(cookie)
            await asyncio.sleep(0.01)
            corpo = json.dumps({"cookie": cookie}).encode()
            writer.write(
                f"HTTP/1.1 200 OK\r\ncontent-length: {len(corpo)}\r\n\r\n".encode()
                + corpo
            )
            await writer.drain()

    async def atender_ate_fechar(reader, writer):
        try:
            await atender(reader, writer)
        except asyncio.IncompleteReadError:
            pass
        finally:
            writer.close()
            await writer.wait_closed()

    server = await asyncio.start_server(atender_ate_fechar, "127.0.0.1", 0)
    porta = server.sockets[0].getsockname()[1]
    async with server:
        yield f"http://127.0.0.1:{porta}", conexoes
