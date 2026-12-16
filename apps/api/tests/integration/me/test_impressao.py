from unittest.mock import AsyncMock

import pytest
from sigaa_client import DocumentUnavailable, SigaaParseError

from api import rate_limit
from api.sigaa import SigaaConnection

from .helpers import CREDENCIAIS


@pytest.mark.parametrize("report", ["enrollment-certificate", "grades"])
def test_previa_exige_sessao_libera_navegacao_e_nao_armazena_html(
    api, cookies, documents, monkeypatch, report
):
    released = []
    release = SigaaConnection.release_navigation

    def unlock(self):
        release(self)
        released.append(self.registration)

    monkeypatch.setattr(SigaaConnection, "release_navigation", unlock)
    url = f"/me/print/{report}"
    assert api.post(url).status_code == 401
    documents.get_printable_report.assert_not_awaited()
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    response = api.post(url)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-type"] == "application/json"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.json() == documents.get_printable_report.return_value
    assert released == [CREDENCIAIS.registration]
    documents.get_printable_report.assert_awaited_once_with(
        report, CREDENCIAIS.registration
    )


def test_previa_recusa_outros_documentos(api, cookies, documents):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    assert api.post("/me/print/transcript").status_code == 422
    documents.get_printable_report.assert_not_awaited()


def test_previa_propaga_recusa_e_falha_do_sigaa(api, cookies, documents):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    documents.get_printable_report.side_effect = DocumentUnavailable("Sem vínculo.")
    refused = api.post("/me/print/grades")
    assert refused.status_code == 422
    assert "Sem vínculo." in refused.json()["detail"]
    documents.get_printable_report.side_effect = SigaaParseError("Incompleto")
    assert api.post("/me/print/grades").status_code == 502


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
    for report in ("enrollment-certificate", "grades"):
        response = api.post(f"/me/print/{report}")
        assert response.status_code == 429
        assert "retry-after" in response.headers
        limit.assert_awaited_with(
            "report-print-account", CREDENCIAIS.registration, 10, 60
        )
    stub_sigaa.created.assert_not_called()
