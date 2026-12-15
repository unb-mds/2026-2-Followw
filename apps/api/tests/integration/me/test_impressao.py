import pytest

from .helpers import CREDENCIAIS


@pytest.mark.parametrize("report", ["enrollment-certificate", "grades"])
def test_previa_exige_sessao_e_nao_armazena_html(api, cookies, documents, report):
    url = f"/me/print/{report}"
    assert api.post(url).status_code == 401
    documents.get_printable_report.assert_not_awaited()
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    response = api.post(url)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-type"] == "application/json"
    assert response.json() == documents.get_printable_report.return_value
    documents.get_printable_report.assert_awaited_once_with(
        report, CREDENCIAIS.registration
    )


def test_previa_recusa_outros_documentos(api, cookies, documents):
    api.cookies.update(cookies(refresh=CREDENCIAIS))
    assert api.post("/me/print/transcript").status_code == 422
    documents.get_printable_report.assert_not_awaited()
