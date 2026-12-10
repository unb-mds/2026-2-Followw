import logging

import api.main  # noqa: F401  garante que o módulo foi importado
from api.core.config import settings


def test_httpx_logs_silenciados():
    assert logging.getLogger("httpx").level == logging.WARNING
    assert logging.getLogger("httpcore").level == logging.WARNING


def test_mintlify_docs_retorna_html_com_redirecionamento(api):
    response = api.get("/docs")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Mintlify" in response.text
    assert settings.docs_url in response.text


def test_rotas_respondem_com_e_sem_prefixo_api(api):
    for path in ("/openapi.json", "/api/openapi.json", "/api/docs"):
        assert api.get(path).status_code == 200
    assert api.get("/api/openapi.json").json()["servers"] == [{"url": "/api"}]


def test_openapi_agrupa_recursos_publicos_sem_ocultar_rotas_privadas(api):
    schema = api.get("/openapi.json").json()
    groups = {group["name"]: group["tags"] for group in schema["x-tagGroups"]}
    assert groups["Public"] == [
        "Public Classrooms",
        "Public Courses",
        "Public Professors",
        "Public Restaurant",
        "Public Search",
        "Public Subjects",
        "Public Units",
    ]
    tags = {tag["name"]: tag for tag in schema["tags"]}
    assert "/public/professors" in schema["paths"]
    assert "/public/professors/{siape}" in schema["paths"]
    assert tags["Public Classrooms"]["x-displayName"] == "Classrooms"
    assert tags["Public Courses"]["x-displayName"] == "Courses"
    assert tags["Public Professors"]["x-displayName"] == "Professors"
    assert tags["Public Restaurant"]["x-displayName"] == "Restaurant"
    assert tags["Public Search"]["x-displayName"] == "Search"
    assert tags["Public Subjects"]["x-displayName"] == "Subjects"
    assert tags["Public Units"]["x-displayName"] == "Units"
    grouped_tags = {tag for group in groups.values() for tag in group}
    for path, methods in schema["paths"].items():
        for operation in methods.values():
            assert set(operation["tags"]) <= grouped_tags
            assert bool(set(operation["tags"]) & set(groups["Public"])) == (
                path.startswith("/public/")
            )


def test_cors_libera_origens_configuradas_com_credenciais(api):
    for origin in ("https://followw.app",):
        response = api.options(
            "/me",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin
        assert response.headers["access-control-allow-credentials"] == "true"


def test_cors_nao_libera_origem_desconhecida(api):
    response = api.get("/docs", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in response.headers
