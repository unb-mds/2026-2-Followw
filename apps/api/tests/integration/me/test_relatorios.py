from unittest.mock import AsyncMock

import pytest
from sigaa_client import DocumentUnavailable, SigaaParseError

from api.db.models import User

from .helpers import CREDENCIAIS

HTML = "<html><body>Relatório</body></html>"
RELATORIOS = pytest.mark.parametrize(
    "path,method",
    [
        ("enrollment-certificate", "get_enrollment_certificate_html"),
        ("grades", "get_grades_html"),
    ],
)


@pytest.fixture
def emitir(documents, request):
    method = AsyncMock(return_value=HTML)
    setattr(documents, request.getfixturevalue("method"), method)
    return method


@RELATORIOS
def test_emite_o_relatorio_em_html_isolado_e_sem_cache(
    client, cookies, emitir, path, method
):
    assert client.post(f"/me/{path}").status_code == 401
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    response = client.post(f"/me/{path}")

    assert response.status_code == 200
    assert response.text == HTML
    assert response.headers["content-type"] == "text/html; charset=utf-8"
    assert response.headers["content-security-policy"] == "sandbox"
    assert response.headers["cache-control"] == "no-store"
    assert "set-cookie" in response.headers
    emitir.assert_awaited_once_with(CREDENCIAIS.registration)


@RELATORIOS
def test_relatorio_usa_a_matricula_atual_de_quem_trocou_de_curso(
    client, database, cookies, emitir, path, method
):
    with database() as session:
        session.add(
            User(
                registration="252000000",
                old_registration=CREDENCIAIS.registration,
                name="Discente",
            )
        )
        session.commit()
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    assert client.post(f"/me/{path}").status_code == 200
    emitir.assert_awaited_once_with("252000000")


@RELATORIOS
@pytest.mark.parametrize(
    "error,status",
    [(DocumentUnavailable("Sem vínculo"), 422), (SigaaParseError("outra tela"), 502)],
)
def test_relatorio_traduz_as_falhas_do_sigaa(
    client, cookies, emitir, path, method, error, status
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    emitir.side_effect = error
    assert client.post(f"/me/{path}").status_code == status
