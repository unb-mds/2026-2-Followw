import asyncio
import json
from unittest.mock import AsyncMock

import httpx
import pytest
from sigaa_client import DocumentUnavailable, SigaaParseError

from api import pdf, rate_limit
from api.sigaa import SigaaConnection

from .helpers import CREDENCIAIS


@pytest.mark.parametrize(
    "path,method,filename",
    [
        ("grades", "get_grades_html", "minhas-notas.pdf"),
        (
            "enrollment-certificate",
            "get_enrollment_certificate_html",
            "atestado-de-matricula.pdf",
        ),
    ],
)
def test_imprime_apenas_apos_liberar_navegacao(
    api, cookies, documents, monkeypatch, path, method, filename
):
    load = AsyncMock(return_value="<p>Aluno fictício</p>")
    setattr(documents, method, load)
    released = []
    release = SigaaConnection.release_navigation

    def unlock(self):
        release(self)
        released.append(self.registration)

    async def render(html):
        assert released == [CREDENCIAIS.registration]
        assert html == load.return_value
        return b"%PDF-1.7\n%%EOF"

    monkeypatch.setattr(SigaaConnection, "release_navigation", unlock)
    monkeypatch.setattr(pdf, "_print", render)
    url = f"/me/{path}"
    assert api.post(url).status_code == 401
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    response = api.post(url)
    assert response.status_code == 200
    load.assert_awaited_once_with(CREDENCIAIS.registration)
    assert response.content.startswith(b"%PDF-")
    assert response.headers["content-disposition"].endswith(filename)
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "no-store"
    load.side_effect = SigaaParseError("incompleto")
    assert api.post(url).status_code == 502


@pytest.mark.parametrize("full", [True, False])
def test_pdfs_diretos_independem_da_fila_e_do_navegador(
    api, cookies, documents, monkeypatch, full
):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    documents.get_grades_html = AsyncMock(return_value="<p>Notas</p>")
    monkeypatch.setattr(pdf, "_QUEUE_TIMEOUT", 0.01)
    monkeypatch.setattr(pdf, "_SLOTS", asyncio.Semaphore(0 if full else 2))
    printer = AsyncMock(side_effect=ConnectionRefusedError)
    monkeypatch.setattr(pdf, "_print", printer)
    assert api.post("/me/grades").status_code == 503
    for path in ["student-card", "transcript"]:
        response = api.post(f"/me/{path}")
        assert response.status_code == 200
        assert response.content.startswith(b"%PDF-")
    assert printer.await_count == (0 if full else 1)


def test_cota_compartilhada_antes_de_acessar_o_sigaa(
    api, cookies, stub_sigaa, monkeypatch, caplog
):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    limit = AsyncMock(
        side_effect=lambda group, *args: (
            rate_limit.Quota(allowed=False, reset=0)
            if group == "report-print-account"
            else None
        )
    )
    monkeypatch.setattr(rate_limit, "_limit", limit)
    for name in ("grades", "enrollment-certificate"):
        response = api.post(f"/me/{name}")
        assert response.status_code == 429
        assert "retry-after" in response.headers
        limit.assert_awaited_with(
            "report-print-account", CREDENCIAIS.registration, 10, 60
        )
    stub_sigaa.created.assert_not_called()
    failures = [
        entry
        for record in caplog.records
        if record.name == "followw"
        and (entry := json.loads(record.message))["event"] == "report.failed"
    ]
    assert [(item["document"], item["reason"], item["stage"]) for item in failures] == [
        ("grades", "rate_limited", "rate_limit"),
        ("enrollment-certificate", "rate_limited", "rate_limit"),
    ]


async def test_rajada_de_50_reserva_antes_do_sigaa(
    api, cookies, documents, monkeypatch
):
    release = asyncio.Event()

    async def load(_registration):
        await release.wait()
        return "<p>Notas</p>"

    documents.get_grades_html = AsyncMock(side_effect=load)
    monkeypatch.setattr(pdf, "_print", AsyncMock(return_value=b"%PDF-1.7\n%%EOF"))
    monkeypatch.setattr(pdf, "_SLOTS", asyncio.Semaphore(2))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=api.app),
        base_url="https://testserver",
        cookies=cookies(refresh=CREDENCIAIS),
    ) as client:
        requests = [asyncio.create_task(client.post("/me/grades")) for _ in range(50)]
        try:
            finished = iter(asyncio.as_completed(requests, timeout=5))
            for _ in range(50 - pdf._MAX_IN_FLIGHT):
                assert (await next(finished)).status_code == 503
        finally:
            release.set()
            responses = await asyncio.gather(*requests)
    statuses = [response.status_code for response in responses]
    assert (
        statuses.count(200)
        == documents.get_grades_html.await_count
        == pdf._MAX_IN_FLIGHT
    )
    assert statuses.count(503) == 50 - pdf._MAX_IN_FLIGHT
    assert pdf._in_flight == 0


def test_fila_cheia_retorna_503_sem_acessar_o_sigaa(
    api, cookies, stub_sigaa, monkeypatch, caplog
):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    monkeypatch.setattr(pdf, "_in_flight", pdf._MAX_IN_FLIGHT)
    assert api.post("/me/grades").status_code == 503
    stub_sigaa.created.assert_not_called()
    logs = [json.loads(r.message) for r in caplog.records if r.name == "followw"]
    failure = next(r for r in logs if r["event"] == "report.failed")
    origin = next(r for r in logs if r["event"] == "origin.failed")
    assert failure["reason"] == "queue_full"
    assert failure["stage"] == "before_sigaa"
    assert failure["document"] == "grades"
    assert failure["in_flight"] == pdf._MAX_IN_FLIGHT
    assert origin["reason"] == "queue_full"
    assert origin["stage"] == "before_sigaa"


@pytest.mark.parametrize(
    "error,status,reason",
    [
        (httpx.ReadTimeout("segredo-timeout"), 502, "sigaa_timeout"),
        (DocumentUnavailable("segredo-recusa"), 422, "sigaa_refused"),
        (SigaaParseError("segredo-parse"), 502, "sigaa_parse_error"),
    ],
)
def test_falhas_do_sigaa_sao_diferenciadas_no_log_sem_vazar_texto(
    api, cookies, documents, caplog, error, status, reason
):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    documents.get_grades_html = AsyncMock(side_effect=error)
    assert api.post("/me/grades").status_code == status
    logs = [json.loads(r.message) for r in caplog.records if r.name == "followw"]
    failure = next(r for r in logs if r["event"] == "report.failed")
    assert failure["document"] == "grades"
    assert failure["stage"] == "sigaa"
    assert failure["reason"] == reason
    operational = [r for r in logs if r["event"] != "sigaa.parse_failed"]
    assert "segredo-" not in json.dumps(operational)
