import pytest
from sqlalchemy import inspect

from api.db.models import Professor, Subject, Unit
from api.modules.public_professors.repository import ProfessorRepository


@pytest.fixture
def catalog(database):
    with database.begin() as session:
        session.add(
            Unit(id=508, code="CIC", name="DEPTO CIÊNCIAS DA COMPUTAÇÃO - BRASÍLIA")
        )
        session.add(
            Subject(code="CIC0205", name="FUNDAMENTOS DE SISTEMAS OPERACIONAIS")
        )
        session.add_all(
            [
                Professor(
                    siape="123",
                    name="MARIA ÁLVARES",
                    unit_id=508,
                    photo=None,
                    description="Pesquisa sistemas.",
                    education=[
                        {
                            "level": "GRADUAÇÃO",
                            "start_year": "2018",
                            "end_year": "2021",
                            "course": "Computação",
                            "institution": "Universidade Estadual de Goiás",
                        }
                    ],
                    interests="Computação",
                    lattes=None,
                    email="maria@unb.br",
                    disciplines=[
                        {"semester": "2026.2", "code": "CIC0205", "occurrences": 2},
                        {"semester": "2025.1", "code": "CIC0108", "occurrences": 1},
                    ],
                ),
                Professor(
                    siape="456",
                    name="JOÃO SILVA",
                    unit_id=673,
                    disciplines=[],
                ),
            ]
        )


def test_lista_paginada_filtra_nome_unidade_e_semestre(client, catalog):
    response = client.get(
        "/public/professors",
        params={"q": "alva", "unit": "508", "semester": "2026.2"},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["total"] == 1
    assert data["items"][0]["siape"] == "123"
    assert data["items"][0]["unit"]["name"].startswith("DEPTO CIÊNCIAS")
    assert "email" not in data["items"][0]
    assert client.get("/api/public/professors").status_code == 200
    assert client.get("/api/professors").status_code == 404

    por_sigla = client.get("/public/professors", params={"unit": " fcte "}).json()
    assert [item["siape"] for item in por_sigla["items"]] == ["456"]

    page = client.get("/public/professors?page=2&page_size=1").json()
    assert page["total"] == 2
    assert len(page["items"]) == 1
    assert client.get("/public/professors?q=____").json()["total"] == 0
    termos = client.get("/public/professors", params={"q": "silva joao"}).json()
    assert [item["siape"] for item in termos["items"]] == ["456"]
    beyond = client.get("/public/professors?page=9223372036854775808").json()
    assert beyond["total"] == 2
    assert beyond["items"] == []


def test_detalhe_traz_perfil_e_disciplinas_com_nome_do_catalogo(client, catalog):
    response = client.get("/public/professors/123")
    assert response.status_code == 200
    data = response.json()
    assert data["description"] == "Pesquisa sistemas."
    assert data["education"] == [
        {
            "level": "GRADUAÇÃO",
            "start_year": "2018",
            "end_year": "2021",
            "course": "Computação",
            "institution": "Universidade Estadual de Goiás",
        }
    ]
    assert data["interests"] == "Computação"
    assert data["email"] == "maria@unb.br"
    assert (
        data["url"] == "https://sigaa.unb.br/sigaa/public/docente/portal.jsf?siape=123"
    )
    assert data["disciplines"] == [
        {
            "semester": "2026.2",
            "code": "CIC0205",
            "occurrences": 2,
            "name": "FUNDAMENTOS DE SISTEMAS OPERACIONAIS",
        },
        {"semester": "2025.1", "code": "CIC0108", "occurrences": 1, "name": None},
    ]
    assert client.get("/public/professors/999").status_code == 404


def test_rota_compartilhada_lista_unidades_com_docentes_do_catalogo(client, catalog):
    response = client.get("/public/units", params={"type": "professors"})
    assert response.status_code == 200
    assert {unit["id"] for unit in response.json()} == {508, 673}


@pytest.mark.parametrize("query", ["CIC", "computacao", "alva CIC", "computacao maria"])
def test_busca_combina_nome_do_docente_e_departamento(client, catalog, query):
    response = client.get("/public/professors", params={"q": query})
    assert response.status_code == 200
    assert [item["siape"] for item in response.json()["items"]] == ["123"]


async def test_listagem_carrega_apenas_campos_do_resumo(async_database):
    async with async_database.begin() as session:
        session.add(Professor(siape="123", name="MARIA", unit_id=673, disciplines=[]))
    async with async_database() as session:
        professors, total = await ProfessorRepository(session).list(
            None, None, None, 1, 20
        )
        assert total == 1
        assert professors[0].unit.name
        assert "education" in inspect(professors[0]).unloaded
        assert "disciplines" in inspect(professors[0]).unloaded


def test_nome_curto_e_paginacao_invalida_retornam_422(client, catalog):
    assert client.get("/public/professors?q=mar").status_code == 200

    for path in (
        "/public/professors?q=ma",
        "/public/professors?q=ma%20%20",
        "/public/professors?q=%20%20%20%20",
        "/public/professors?q=abcd%00",
        f"/public/professors?q={'a' * 33}",
        "/public/professors?unit=32768",
        "/public/professors?unit=0",
        "/public/professors?unit=XYZ",
        "/public/professors?unit=%C2%B2",
        "/public/professors?unit=",
        "/public/professors?page=0",
        "/public/professors?page_size=101",
        "/public/professors/12a4",
        "/public/professors/%C2%B2",
    ):
        assert client.get(path).status_code == 422


def test_docente_listado_com_siape_longo_abre_o_perfil(client, database):
    with database.begin() as session:
        session.add(Professor(siape="0123456789", name="DOCENTE", unit_id=673))
    professor = client.get("/public/professors").json()["items"][0]
    assert professor["siape"] == "0123456789"
    assert client.get(f"/public/professors/{professor['siape']}").status_code == 200


def test_docente_sem_siape_fica_fora_do_catalogo(client, catalog, database):
    with database.begin() as session:
        session.add(Professor(name="JOÃO DA TURMA", unit_id=673))

    data = client.get("/public/professors", params={"q": "joão"}).json()
    assert [item["siape"] for item in data["items"]] == ["456"]
    assert data["total"] == 1
