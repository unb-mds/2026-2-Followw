import pytest
from sigaa_client import (
    Grade,
)

from api.db.models import (
    User,
)

from .helpers import (
    CATALOG_URL,
    RECOMMENDED,
)


@pytest.mark.parametrize("kind", ["required", "optional", None])
def test_catalogo_preserva_as_alternativas_completas_sem_oferta(scene, kind):
    scene.subject("DA_MATRIZ", offer=False, kind="required")
    scene.subject("EXTERNA", offer=False, kind=None)
    scene.subject("SEM_OFERTA", offer=False, kind=None)
    groups = [["DA_MATRIZ"], ["EXTERNA", "SEM_OFERTA"]]
    scene.subject("FGA0999", kind=kind, prerequisites=groups, corequisites=groups)
    response = scene.client.get(CATALOG_URL, params={"code": "FGA0999"})
    assert response.status_code == 200
    (item,) = response.json()["items"]
    for field in ("prerequisites", "corequisites"):
        assert [[r["code"] for r in g] for g in item[field]] == groups


def test_recomendacao_aceita_apenas_o_grupo_completo_fora_da_matriz(scene):
    scene.subject("DA_MATRIZ", offer=False, kind="required")
    scene.subject("EXTERNA", offer=False, kind=None)
    scene.subject("SEM_OFERTA", offer=False, kind=None)
    groups = [["DA_MATRIZ"], ["EXTERNA", "SEM_OFERTA"]]
    scene.subject("FGA0999", prerequisites=groups, corequisites=groups)
    scene.history("EXTERNA", grade=Grade.MM)
    assert all(item["code"] != "FGA0999" for item in scene.get())
    scene.history("SEM_OFERTA", grade=Grade.MM)
    assert any(item["code"] == "FGA0999" for item in scene.get())


def test_recomendacoes_exigem_login(api):
    assert api.get(CATALOG_URL, params=RECOMMENDED).status_code == 401


def test_filtros_mantem_a_busca_comum(scene, stub_sigaa):
    scene.subject("A")
    (item,) = scene.client.get(CATALOG_URL, params={"unit": "673"}).json()["items"]
    assert item["recommendation"] is None
    stub_sigaa.profile.get_profile.assert_not_awaited()


def test_busca_comum_mostra_o_tipo_na_matriz_pelo_cache(scene, stub_sigaa):
    scene.subject("REQ", kind="required", period=1)
    scene.subject("OPT", kind="optional")
    scene.subject("COMP", kind="complementary")
    scene.subject("FREE", kind=None)
    result = scene.client.get(CATALOG_URL, params={"unit": "673"}).json()["items"]
    assert {i["code"]: i["kind"] for i in result} == {
        "COMP": "optional",
        "FREE": "free",
        "OPT": "optional",
        "REQ": "mandatory",
    }
    stub_sigaa.profile.get_profile.assert_not_awaited()
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()
    assert {i["code"]: i["kind"] for i in scene.get()} == {
        "REQ": "mandatory",
        "COMP": "optional",
        "OPT": "optional",
    }


@pytest.mark.parametrize("period", [1, 5, 0, None])
def test_busca_e_recomendacoes_informam_apenas_semestre_positivo_do_fluxo(
    scene, period
):
    scene.subject("REQ", kind="required", period=period)
    scene.subject("FREE", kind=None)
    catalog = scene.client.get(CATALOG_URL, params={"unit": "673"}).json()["items"]
    for results in (catalog, scene.get()):
        items = {item["code"]: item for item in results}
        assert items["REQ"]["curriculum_period"] == (
            period if period and period > 0 else None
        )
        if results is catalog:
            assert items["FREE"]["curriculum_period"] is None
    scene.user(curriculum_id=None, entry_semester=None)
    assert all(
        item["curriculum_period"] is None
        for item in scene.client.get(CATALOG_URL, params={"unit": "673"}).json()[
            "items"
        ]
    )
    scene.client.cookies.clear()
    assert all(
        item["curriculum_period"] is None
        for item in scene.client.get(CATALOG_URL, params={"unit": "673"}).json()[
            "items"
        ]
    )


def test_tipo_e_nulo_sem_matriz_ou_sem_login(scene):
    scene.subject("A")
    with scene.db.begin() as session:
        user = session.get(User, scene.user_id)
        user.course_id = user.curriculum_id = None

    def kinds():
        return [
            i["kind"]
            for i in scene.client.get(CATALOG_URL, params={"unit": "673"}).json()[
                "items"
            ]
        ]

    assert kinds() == [None]
    scene.client.cookies.clear()
    assert kinds() == [None]
