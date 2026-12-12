import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx

from api.sigaa_transport import close_sigaa_transport, sigaa_transport


async def test_clients_reaproveitam_as_conexoes_do_mesmo_pool(monkeypatch):
    fechados = []

    async def fechar(pool):
        fechados.append(pool)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "aclose", fechar)
    primeiro, segundo = sigaa_transport(), sigaa_transport()

    async with httpx.AsyncClient(transport=primeiro):
        pass

    assert primeiro._pool is segundo._pool
    assert fechados == []


async def test_fechar_o_pool_faz_o_proximo_client_abrir_outro():
    antes = sigaa_transport()
    await close_sigaa_transport()
    assert sigaa_transport()._pool is not antes._pool


async def test_conexao_compartilhada_nao_mistura_cookies_das_sessoes():
    sessoes = {
        "ana": {"JSESSIONID": "ana"},
        "beto": {"JSESSIONID": "beto"},
        "publico": {},
    }
    async with _servidor() as (url, conexoes):
        clients = {
            nome: httpx.AsyncClient(
                base_url=url, cookies=cookies, transport=sigaa_transport()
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
        await close_sigaa_transport()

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
            writer.close()

    server = await asyncio.start_server(atender_ate_fechar, "127.0.0.1", 0)
    porta = server.sockets[0].getsockname()[1]
    async with server:
        yield f"http://127.0.0.1:{porta}", conexoes
