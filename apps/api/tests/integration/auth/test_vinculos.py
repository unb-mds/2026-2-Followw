"""Contas com mais de um vínculo; a tela do SIGAA aqui é inventada."""

from datetime import UTC, datetime

import httpx
import pytest
import respx

from api.cookies import REFRESH_COOKIE_NAME, decrypt_cookie
from api.core.config import settings
from api.db.models import User

from ..conftest import FakeSigaa

LOGIN = {"registration": "251000000", "password": "senha123"}
LINKS = "/sigaa/vinculos.jsf"


def _linha(numero: int, *celulas: str) -> str:
    href = f"/sigaa/escolhaVinculo.do?dispatch=escolher&vinculo={numero}"
    colunas = "".join(f'<td><a href="{href}">{texto}</a></td>' for texto in celulas)
    return f"<tr>{colunas}</tr>"


class SigaaComVinculos(FakeSigaa):
    def __init__(self, *kinds: str) -> None:
        super().__init__()
        self.tela = "".join(
            _linha(index, kind, f"25100000{index}", f"Curso: CURSO {index}")
            for index, kind in enumerate(kinds, start=1)
        )
        self.escolhido: str | None = None

    def _sigaa(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == LINKS:
            tela = f'<table class="tabela-selecao-vinculo">{self.tela}</table>'
            return httpx.Response(200, text=tela)
        if path == "/sigaa/escolhaVinculo.do":
            self.escolhido = request.url.params["vinculo"]
            return httpx.Response(
                302, headers={"location": "/sigaa/portais/discente/discente.jsf"}
            )
        response = super()._sigaa(request)
        if path == "/sigaa/login/cas":
            response.headers["location"] = LINKS
        return response


@pytest.fixture(autouse=True)
def ligado(monkeypatch):
    monkeypatch.setattr(settings, "multiple_links_enabled", True)


@pytest.fixture
def vinculos():
    abertos = []

    def _abrir(*kinds: str) -> SigaaComVinculos:
        fake = SigaaComVinculos(*kinds)
        mock = respx.mock()
        mock.start()
        abertos.append(mock)
        mock.route(host__in=["sigaa.unb.br", "autenticacao.unb.br"]).mock(
            side_effect=fake
        )
        return fake

    yield _abrir
    for mock in abertos:
        mock.stop()


def test_login_com_dois_vinculos_devolve_a_lista(client, vinculos):
    vinculos("Discente", "Discente")

    response = client.post("/auth/sigaa", json=LOGIN)

    assert response.status_code == 409
    assert response.headers["cache-control"] == "no-store"
    links = response.json()["detail"]["links"]
    assert [item["id"] for item in links] == ["251000001", "251000002"]
    assert REFRESH_COOKIE_NAME not in response.cookies


def test_vinculo_escolhido_abre_a_sessao_e_fica_no_cookie(client, vinculos):
    sigaa = vinculos("Discente", "Discente")

    response = client.post("/auth/sigaa", json=LOGIN | {"link": "251000002"})

    assert response.status_code == 200
    assert sigaa.escolhido == "2"
    claims = decrypt_cookie(REFRESH_COOKIE_NAME, response.cookies[REFRESH_COOKIE_NAME])
    assert claims["link"] == "251000002"


def test_um_so_vinculo_de_aluno_e_escolhido_sozinho(client, vinculos):
    sigaa = vinculos("Docente", "Discente")

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    assert sigaa.escolhido == "2"


def test_vinculo_que_nao_existe_devolve_a_lista(client, vinculos):
    vinculos("Discente", "Discente")

    response = client.post("/auth/sigaa", json=LOGIN | {"link": "999999999"})

    assert response.status_code == 409


def test_desligado_o_login_falha_como_antes(client, vinculos, monkeypatch):
    monkeypatch.setattr(settings, "multiple_links_enabled", False)
    sigaa = vinculos("Discente", "Discente")

    response = client.post("/auth/sigaa", json=LOGIN | {"link": "251000002"})

    assert response.status_code == 502
    assert sigaa.escolhido is None


def test_sem_entrada_automatica_pergunta_mesmo_com_um_so(client, vinculos, monkeypatch):
    monkeypatch.setattr(settings, "multiple_links_auto_select", False)
    vinculos("Docente", "Discente")

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 409


def test_pode_esconder_os_vinculos_nao_suportados(client, vinculos, monkeypatch):
    monkeypatch.setattr(settings, "multiple_links_show_unsupported", False)
    vinculos("Docente", "Discente", "Discente")

    links = client.post("/auth/sigaa", json=LOGIN).json()["detail"]["links"]

    assert [item["kind"] for item in links] == ["Discente", "Discente"]


@pytest.mark.parametrize(("escolhido", "relido"), [("1", False), ("2", True)])
def test_outro_vinculo_vence_o_cache_da_conta(
    client, vinculos, database, escolhido, relido
):
    agora = datetime.now(UTC)
    with database.begin() as session:
        session.add(
            User(
                name="Participante",
                registration="251000001",
                old_registration=LOGIN["registration"],
                profile_synced_at=agora,
                classrooms_synced_at=agora,
                grades_synced_at=agora,
            )
        )
    sigaa = vinculos("Discente", "Discente")

    body = LOGIN | {"link": f"25100000{escolhido}"}
    assert client.post("/auth/sigaa", json=body).status_code == 200

    assert (sigaa.profile_requests > 0) is relido
