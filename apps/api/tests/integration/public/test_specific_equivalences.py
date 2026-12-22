from sigaa_client import Grade

from api.db.models import Classroom, CurriculumEquivalence

from ..me.helpers import CREDENCIAIS
from ..recommendations.helpers import Scenario


def _setup(client, database):
    scene = Scenario(database, client)
    outra = scene.curriculum(code="200/1", valid_from="2025.1", sigaa_id=2001)
    scene.subject("FGA0108", kind="required", period=2, equivalences=[["GER0001"]])
    scene.subject("FGA0137", kind="required", period=3, prerequisites=[["FGA0108"]])
    scene.subject("EST0058", kind="required", period=2)
    scene.subject("DEP0001", kind="required", period=3, prerequisites=[["EST0058"]])
    scene.subject("MAT0038", kind=None, offer=True)
    scene.subject("GER0001", kind=None, offer=False)
    scene.subject("EST0065", kind=None, offer=False)
    scene.subject("EST0079", kind=None, offer=False)
    for code in ("FGA0108", "FGA0137"):
        scene.component(code, matrix=outra)
    with database.begin() as session:
        session.add_all(
            [
                CurriculumEquivalence(
                    curriculum_id=scene.matrix,
                    subject_code="FGA0108",
                    equivalences=[["MAT0038"], ["GER0001"]],
                ),
                CurriculumEquivalence(
                    curriculum_id=scene.matrix,
                    subject_code="EST0058",
                    equivalences=[["EST0065", "EST0079"]],
                ),
            ]
        )
    return scene, outra


def _codes(response):
    assert response.status_code == 200, response.text
    return [item["code"] for item in response.json()["items"]]


def test_busca_e_curriculo_isolam_equivalencias_especificas_e_preservam_sobreposicao(
    client, database, cookies
):
    scene, outra = _setup(client, database)

    # Anônimo não vê nem busca pela equivalência específica da matriz do aluno.
    anon = client.get("/public/subjects", params={"code": "FGA0108"}).json()["items"][0]
    assert anon["specific_equivalences"] is None
    assert _codes(client.get("/public/subjects", params={"q": "MAT0038"})) == [
        "MAT0038"
    ]

    # Aluno da matriz com a regra busca nos dois sentidos e mantém GER0001 mesmo sem oferta.
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    own = client.get("/public/subjects", params={"code": "FGA0108"}).json()["items"][0]
    assert own["offered_equivalences"] == []
    assert [[r["code"] for r in g] for g in own["specific_equivalences"]] == [
        ["MAT0038"],
        ["GER0001"],
    ]
    assert _codes(client.get("/public/subjects", params={"q": "MAT0038"})) == [
        "FGA0108",
        "MAT0038",
    ]
    assert _codes(client.get("/public/subjects", params={"q": "FGA0108"})) == [
        "FGA0108",
        "GER0001",
        "MAT0038",
    ]

    scene.user(curriculum_id=None)
    sem_matriz = client.get("/public/subjects", params={"code": "FGA0108"}).json()[
        "items"
    ][0]
    assert sem_matriz["specific_equivalences"] is None

    # Trocando para outra matriz, a equivalência deixa de valer.
    scene.user(curriculum_id=outra)
    other = client.get("/public/subjects", params={"code": "FGA0108"}).json()["items"][
        0
    ]
    assert other["specific_equivalences"] is None
    assert _codes(client.get("/public/subjects", params={"q": "MAT0038"})) == [
        "MAT0038"
    ]

    # Endpoint de currículo usa a matriz solicitada, não a do usuário autenticado.
    with database.begin() as session:
        session.add(Classroom(subject_code="GER0001", number="01", semester="2025.1"))
    matrix_resp = client.get(
        f"/public/courses/{scene.course_id}/curriculum",
        params={"entry_semester": "2020.1"},
    )
    assert matrix_resp.status_code == 200, matrix_resp.text
    subjects = {
        s["code"]: s
        for period in matrix_resp.json()["periods"]
        for s in period["subjects"]
    }
    assert [
        [r["code"] for r in g] for g in subjects["FGA0108"]["specific_equivalences"]
    ] == [
        ["MAT0038"],
        ["GER0001"],
    ]


def test_available_exige_grupo_completo_de_equivalencia_especifica(
    client, database, cookies
):
    scene, _ = _setup(client, database)
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    scene.history("MAT0038", grade=Grade.MM)
    scene.history("EST0065", grade=Grade.MM)
    available = _codes(
        client.get("/public/subjects", params={"available": True, "semester": "2026.2"})
    )
    assert "FGA0137" in available
    assert "DEP0001" not in available

    scene.history("EST0079", grade=Grade.MM)
    available = _codes(
        client.get("/public/subjects", params={"available": True, "semester": "2026.2"})
    )
    assert "DEP0001" in available
