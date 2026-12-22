from datetime import datetime
from io import BytesIO
from unittest.mock import AsyncMock

import pytest
from pydantic import SecretStr
from pypdf import PdfReader
from sigaa_client import Credentials

PATH = "/me/enrollments"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))
MDS = {"code": "FGA0138", "number": "02", "semester": "2027.1"}
OUTRA = {"code": "FCTE0001", "number": "01", "semester": "2027.1"}


@pytest.fixture(autouse=True)
def espera(monkeypatch):
    sleep = AsyncMock()
    monkeypatch.setattr("api.modules.enrollments.router.asyncio.sleep", sleep)
    return sleep


def test_solicita_matricula_e_devolve_as_turmas(api, cookies, stub_sigaa):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = api.post(PATH, json={"classrooms": [MDS, OUTRA]})
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["classrooms"] == [MDS, OUTRA]
    assert datetime.fromisoformat(response.json()["submitted_at"]).tzinfo is not None
    stub_sigaa.created.assert_not_called()


def test_atualiza_matricula_retirando_turmas(api, cookies):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = api.post(PATH, json={"removed": [MDS]})
    assert response.status_code == 201
    assert response.json()["classrooms"] == []
    assert response.json()["removed"] == [MDS]

    troca = {"classrooms": [{**MDS, "number": "03"}], "removed": [MDS]}
    assert api.post(PATH, json=troca).status_code == 201

    igual = {"classrooms": [MDS], "removed": [MDS]}
    assert api.post(PATH, json=igual).status_code == 422


def test_baixa_comprovante_de_exemplo_em_pdf(api, cookies):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = api.post(f"{PATH}/receipt")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "no-store"
    assert "comprovante-matricula.pdf" in response.headers["content-disposition"]
    (page,) = PdfReader(BytesIO(response.content), strict=True).pages
    assert "Nenhuma solicitação foi registrada no SIGAA." in page.extract_text()


def test_matricula_exige_login(api):
    assert api.post(PATH, json={"classrooms": [MDS]}).status_code == 401
    assert api.post(f"{PATH}/receipt").status_code == 401


def test_recusa_turmas_invalidas(api, cookies, subtests):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    cases = {
        "sem turmas": [],
        "matéria repetida": [MDS, {**MDS, "number": "03"}],
        "código inválido": [{**MDS, "code": "fga138"}],
        "semestre inválido": [{**MDS, "semester": "2027"}],
        "campo desconhecido": [{**MDS, "room": "S9"}],
        "turmas demais": [{**MDS, "code": f"FGA{n:04}"} for n in range(21)],
    }
    for name, classrooms in cases.items():
        with subtests.test(name):
            response = api.post(PATH, json={"classrooms": classrooms})
            assert response.status_code == 422
