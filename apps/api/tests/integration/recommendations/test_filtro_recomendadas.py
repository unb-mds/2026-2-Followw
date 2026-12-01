from .helpers import CATALOG_URL, codes, reasons


def test_filtros_restringem_so_as_recomendadas(scene):
    scene.subject("CURTA", hours=30, kind="required", period=1)
    scene.subject("LONGA", hours=90, kind="required", period=1)
    scene.subject("BLOQUEADA", hours=30, prerequisites=[["FALTA"]])
    scene.subject("LIVRE", hours=30, kind=None)
    assert codes(scene.get(params={"hours": 30})) == ["CURTA"]
    assert set(codes(scene.get(params={"hours": ["30", "90+"]}))) == {"CURTA", "LONGA"}


def test_tipo_da_matriz_filtra_as_recomendadas(scene):
    scene.subject("OBR", kind="required", period=1)
    scene.subject("OPT", kind="optional")
    assert codes(scene.get(params={"kind": "mandatory"})) == ["OBR"]
    assert codes(scene.get(params={"kind": "optional"})) == ["OPT"]
    assert scene.get(params={"kind": "free"}) == []


def test_recomendadas_mantem_a_ordem_do_ranking_e_os_motivos(scene):
    scene.subject("OPT", kind="optional")
    scene.subject("OBR", kind="required", period=1)
    items = scene.get(params={"offered": True})
    assert codes(items) == ["OBR", "OPT"]
    assert reasons(items[0])


def test_busca_comum_nao_traz_recomendacao(scene):
    scene.subject("A", hours=30)
    (item,) = scene.client.get(CATALOG_URL, params={"hours": 30}).json()["items"]
    assert item["recommendation"] is None
