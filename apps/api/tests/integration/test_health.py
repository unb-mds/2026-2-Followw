from fastapi.testclient import TestClient

from api.db.main import get_sessionmaker
from api.main import app


def test_health_responde_ok_com_o_banco_no_ar(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"


def test_health_sem_banco_retorna_503():
    def banco_fora():
        raise ConnectionRefusedError

    app.dependency_overrides[get_sessionmaker] = lambda: banco_fora
    try:
        with TestClient(app) as client:
            response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503


def test_health_fica_fora_do_openapi(api):
    assert "/health" not in api.get("/openapi.json").json()["paths"]
