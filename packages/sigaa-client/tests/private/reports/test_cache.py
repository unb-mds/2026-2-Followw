import asyncio
from collections import Counter
from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import SigaaClient, SigaaParseError
from sigaa_client.config import REPORT_JAWR_LOADER_PATH
from sigaa_client.private import report_html
from sigaa_client.private.reports import prepare_grades

from .helpers import GRADES

CSS = "/shared/css/ufrn_relatorio.css"
REF = report_html.ResourceRef(CSS)


def test_cache_limita_memoria_de_unicode_e_remove_os_mais_antigos():
    for i in range(5):
        report_html._cache_asset(str(i), "😀" + "a" * (512 * 1024 - 4))
    assert list(report_html._asset_cache) == ["2", "3", "4"]


def test_cache_renova_sem_duplicar_e_expira_em_uma_hora(monkeypatch):
    now = 0
    monkeypatch.setattr(report_html, "monotonic", lambda: now)
    for i in range(64):
        report_html._cache_asset(str(i), "a")
    report_html._cache_asset("0", "b")
    report_html._cache_asset("64", "c")
    assert len(report_html._asset_cache) == 64
    assert report_html._cached("1") is None
    now = 3599
    assert report_html._cached("0") == "b"
    now = 3600
    assert report_html._cached("0") is None


async def test_recurso_maior_que_o_cache_continua_disponivel_no_pedido(
    session, monkeypatch
):
    monkeypatch.setattr(report_html, "_MAX_CACHE_BYTES", 1024)
    report_html._cache_asset(CSS, "a" * 600)
    bundle = "/bundles/css/sigaa_base.css"
    path = await report_html._resolve_jawr_bundle(session, bundle)
    assert report_html._cached(bundle) == path
    assert report_html._cached(CSS) is None
    session.get_static.side_effect = None
    session.get_static.return_value = httpx.Response(
        200, text="b" * 1024, headers={"Content-Type": "text/css"}
    )
    assert await report_html._fetch_asset(session, CSS) == "b" * 1024
    assert report_html._cached(CSS) is None
    assert report_html._cached(bundle) == path


async def test_cache_frio_agrupa_recursos_de_25_alunos_sem_misturar_notas(session):
    calls = Counter()
    asset = session.get_static.side_effect

    async def fetch(path):
        calls[path] += 1
        await asyncio.sleep(0)
        return await asset(path)

    async def report(index):
        registration = str(1000 + index)
        html = GRADES.replace("111", registration).replace("Ana", f"Aluno {index}")
        html = html.replace("MAT1", f"MAT{registration}")
        html = html.replace(
            "</head>",
            "<script>JAWR.loader.style('/bundles/css/sigaa_base.css', 'all');</script></head>",
        )
        client = AsyncMock(get_static=AsyncMock(side_effect=fetch))
        result = await prepare_grades(client, html, registration)
        doc = BeautifulSoup(result, "lxml")
        assert (
            doc.select_one("#identificacao").get_text()
            == f"Aluno(a): Aluno {index} - {registration}"
        )
        assert doc.select_one("tbody td").get_text() == f"MAT{registration}"

    await asyncio.gather(*(report(i) for i in range(25)))
    assert calls[REPORT_JAWR_LOADER_PATH] == calls[CSS] == 1
    assert len(calls) == 5 and sum(calls.values()) == 5
    assert not report_html._pending
    assert all(
        "Aluno" not in data and "MAT" not in data
        for _, data in report_html._asset_cache.values()
    )


async def test_recurso_publico_nao_envia_nem_altera_cookies_da_sessao():
    async def handle(request):
        if request.url.path == CSS:
            assert (
                "cookie" not in request.headers
                and "authorization" not in request.headers
            )
            return httpx.Response(
                200, headers={"Set-Cookie": "JSESSIONID=publico; Path=/"}
            )
        assert request.headers["cookie"] == "JSESSIONID=aluno"
        return httpx.Response(200)

    async with SigaaClient(
        session_token="aluno", transport=httpx.MockTransport(handle)
    ) as client:
        await client._session.get_static(CSS)
        await client._session.get_static(CSS)
        await client._session.get("/sigaa/portal")


async def test_recurso_publico_nao_segue_redirecionamento():
    calls = 0

    def handle(_request):
        nonlocal calls
        calls += 1
        return httpx.Response(302, headers={"Location": "/outro"})

    async with SigaaClient(
        session_token="aluno", transport=httpx.MockTransport(handle)
    ) as client:
        response = await client._session.get_static(CSS)
    assert response.status_code == 302
    assert calls == 1


@pytest.mark.parametrize("cancel_owner", [True, False])
async def test_cancelar_um_pedido_preserva_o_outro(session, cancel_owner):
    started = asyncio.Event()
    release = asyncio.Event()
    asset = session.get_static.side_effect

    async def slow(path):
        started.set()
        await release.wait()
        return await asset(path)

    session.get_static.side_effect = slow
    owner = asyncio.create_task(report_html._fetch_ref(session, REF))
    await started.wait()
    waiter = asyncio.create_task(report_html._fetch_ref(session, REF))
    await asyncio.sleep(0)
    cancelled, remaining = (owner, waiter) if cancel_owner else (waiter, owner)
    cancelled.cancel()
    with pytest.raises(asyncio.CancelledError):
        await cancelled
    release.set()
    assert "color: red" in await remaining
    assert session.get_static.await_count == (2 if cancel_owner else 1)
    assert not report_html._pending


async def test_falha_nao_compartilha_excecao_nem_envenena_cache(session):
    async def unavailable(path):
        await asyncio.sleep(0)
        raise httpx.ReadTimeout("detalhe privado")

    failed = AsyncMock(get_static=AsyncMock(side_effect=unavailable))
    first, second = await asyncio.gather(
        report_html._fetch_ref(failed, REF),
        report_html._fetch_ref(session, REF),
        return_exceptions=True,
    )
    assert isinstance(first, httpx.ReadTimeout)
    assert isinstance(second, SigaaParseError) and "privado" not in str(second)
    session.get_static.assert_not_called()
    assert not report_html._pending
    assert "color: red" in await report_html._fetch_ref(session, REF)
