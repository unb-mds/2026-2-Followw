import pytest

from api.db.models import Unit


@pytest.fixture
def units(database):
    with database.begin() as session:
        session.add_all(
            [
                Unit(id=508, code="CIC", name="DEPTO CIÊNCIAS DA COMPUTAÇÃO"),
                Unit(id=999, name="UNIDADE SEM SIGLA"),
            ]
        )


def test_lista_as_unidades_gravadas_em_ordem_alfabetica(client, units):
    response = client.get("/public/units")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == [
        {"id": 673, "code": "FCTE", "name": "CAMPUS UNB GAMA"},
        {"id": 508, "code": "CIC", "name": "DEPTO CIÊNCIAS DA COMPUTAÇÃO"},
        {"id": 999, "code": None, "name": "UNIDADE SEM SIGLA"},
    ]


@pytest.mark.parametrize(
    "q,expected",
    [("cic", [508]), ("computacao", [508]), ("gama", [673]), ("sem sigla", [999])],
)
def test_busca_por_sigla_ou_nome_sem_acento(client, units, q, expected):
    response = client.get("/public/units", params={"q": q})

    assert [unit["id"] for unit in response.json()] == expected


def test_rejeita_caracteres_de_controle_na_busca(client):
    assert client.get("/public/units", params={"q": "cic\x00"}).status_code == 422


def test_nao_consulta_o_sigaa_e_nao_tem_filtro_de_origem(api):
    route = api.get("/openapi.json").json()["paths"]["/public/units"]["get"]

    assert route["tags"] == ["Public Units"]
    assert [p["name"] for p in route["parameters"]] == ["q"]
    assert "502" not in route["responses"]
