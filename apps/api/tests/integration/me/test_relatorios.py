import asyncio
from unittest.mock import AsyncMock

import pytest
from sigaa_client import SigaaParseError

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
    api, cookies, stub_sigaa, monkeypatch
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
