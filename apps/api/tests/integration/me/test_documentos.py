from unittest.mock import AsyncMock

import pytest
from sigaa_client import (
    DocumentUnavailable,
    MissingProfilePhoto,
    SigaaParseError,
)

from api.cookies import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
)
from api.db.main import get_sessionmaker
from api.errors import ENROLLMENT_PROCESSING_MESSAGE

from .helpers import (
    _SEM_FOTO,
    CREDENCIAIS,
    DOCUMENT_DOWNLOADS,
)


@pytest.mark.parametrize(
    "path,method,filename",
    [
        ("student-card", "get_student_card_pdf", "carteirinha.pdf"),
        ("transcript", "get_transcript_pdf", "historico.pdf"),
    ],
)
def test_download_documento_preserva_conteudo_cookies_e_nao_usa_cache(
    client, cookies, documents, fila, path, method, filename
):
    def banco_proibido():
        pytest.fail("Download de documento não deve usar banco")

    client.app.dependency_overrides[get_sessionmaker] = lambda: banco_proibido
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    for _ in range(2):
        response = client.post(f"/me/{path}")
        assert response.status_code == 200
        assert response.content == getattr(documents, method).return_value
        assert response.headers["content-type"] == "application/pdf"
        assert (
            response.headers["content-disposition"]
            == f"attachment; filename*=UTF-8''{filename}"
        )
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["cache-control"] == "no-store"
        assert int(response.headers["content-length"]) == len(response.content)
        assert ACCESS_COOKIE_NAME in response.cookies
        assert REFRESH_COOKIE_NAME in response.cookies
    assert getattr(documents, method).await_count == 2
    assert fila.jobs == []


@pytest.mark.parametrize("path,method", DOCUMENT_DOWNLOADS)
def test_download_documento_exige_login(client, stub_sigaa, documents, path, method):
    assert client.post(f"/me/{path}").status_code == 401
    getattr(documents, method).assert_not_awaited()
    stub_sigaa.created.assert_not_called()


@pytest.mark.parametrize("path,method", DOCUMENT_DOWNLOADS)
def test_download_documento_traduz_erros(client, cookies, documents, path, method):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    getattr(documents, method).side_effect = SigaaParseError("PDF inválido")
    assert client.post(f"/me/{path}").status_code == 502


@pytest.mark.parametrize("path,method", DOCUMENT_DOWNLOADS)
def test_download_recusado_pelo_sigaa_retorna_422_com_motivo(
    client, cookies, documents, path, method, eventos
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    getattr(documents, method).side_effect = DocumentUnavailable("Motivo do SIGAA")
    response = client.post(f"/me/{path}")
    assert response.status_code == 422
    (log,) = eventos("request.completed", status_code=422)
    assert log["reason"] == "document_unavailable"
    assert log["error_type"] == "DocumentUnavailable"
    assert "Motivo do SIGAA" not in str(log)
    assert response.json() == {
        "detail": "Não foi possível emitir o documento: Motivo do SIGAA"
    }


@pytest.mark.parametrize(
    "path,method",
    [("transcript", "get_transcript_pdf"), ("grades", "get_grades_html")],
)
def test_processamento_bloqueia_historico_e_notas_sem_encerrar_sessao(
    client, cookies, documents, path, method, eventos
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    erro = DocumentUnavailable(
        "Por favor aguarde até o fim do processamento das matrículas."
    )
    setattr(documents, method, AsyncMock(side_effect=erro))

    response = client.post(f"/me/{path}")

    assert response.status_code == 409
    assert response.json() == {"detail": ENROLLMENT_PROCESSING_MESSAGE}
    assert REFRESH_COOKIE_NAME in client.cookies
    assert eventos("request.completed", status_code=409, reason="enrollment_processing")


@pytest.mark.parametrize(
    ("mensagem", "motivo"),
    [
        ("Discente 251000000 sem vínculo ativo", "document_enrollment_restriction"),
        (
            "Por favor aguarde até o fim do processamento das matrículas.",
            "enrollment_processing",
        ),
    ],
)
def test_recusa_do_documento_registra_so_a_categoria(
    client, cookies, documents, eventos, mensagem, motivo
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    documents.get_student_card_pdf.side_effect = DocumentUnavailable(mensagem)
    assert client.post("/me/student-card").status_code == 422
    (log,) = eventos("request.completed", status_code=422)
    assert log["reason"] == motivo
    assert "251000000" not in str(log)


def test_carteirinha_sem_foto_explica_o_motivo(
    client, cookies, documents, restaurant, eventos
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    error = MissingProfilePhoto("Discente não possui foto")
    documents.get_student_card_pdf.side_effect = error
    restaurant.get_restaurant_credentials.side_effect = error
    for response in (client.post("/me/student-card"), client.get("/me/ru-token")):
        assert response.status_code == 422
        assert response.json() == {"detail": _SEM_FOTO}
    logs = eventos(
        "request.completed",
        status_code=422,
        reason="missing_profile_photo",
        error_type="MissingProfilePhoto",
    )
    assert [log["route"] for log in logs] == ["/me/student-card", "/me/ru-token"]


@pytest.mark.parametrize("path", ["student-card", "transcript"])
def test_openapi_documenta_download_documento(api, path):
    methods = api.get("/openapi.json").json()["paths"][f"/me/{path}"]
    route = methods["post"]
    assert route["tags"] == ["Me"]
    assert {"401", "422", "502"} <= route["responses"].keys()
    assert route["responses"]["200"]["content"] == {
        "application/pdf": {"schema": {"type": "string", "format": "binary"}}
    }
