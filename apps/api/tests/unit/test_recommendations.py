from types import SimpleNamespace

import pytest

from api.modules.public_courses.service import select_curriculum
from api.modules.recommendations.ranking import (
    CatalogSubject,
    Component,
    chain_length,
    components_by_code,
    dependency_graph,
    descendants,
    rank,
    scoped_rules,
    target_period,
)

FLOW = [
    Component(subject_code=code, kind="required", period=period)
    for code, period in (("A", 1), ("B", 1), ("C", 2), ("D", 2))
]


@pytest.mark.parametrize(
    ("done", "expected"),
    [
        (set(), 1),
        ({"A"}, 2),
        ({"A", "C"}, 2),
        ({"A", "B", "C"}, 2),
        ({"A", "B", "C", "D"}, 3),
    ],
)
def test_periodo_alvo_pela_metade_e_pela_conclusao(done, expected):
    assert target_period(components_by_code(FLOW), done, set()) == expected


def test_periodo_alvo_apos_mediana_inferior_das_matriculadas_e_duplicadas():
    flow = components_by_code(
        [
            Component(subject_code=code, kind="required", period=period)
            for code, period in (("A", 2), ("B", 4), ("C", 4), ("D", 6), (" a ", 8))
        ]
        + [Component(subject_code="A", kind="optional", period=0)]
    )
    assert flow["A"].period == 2
    assert target_period(flow, set(), {"A", "B", "C", "D"}) == 5
    optional = [Component(subject_code="X", kind="optional", period=0)]
    assert target_period(components_by_code(optional), set(), set()) is None


def test_cadeias_toleram_pre_requisitos_ciclicos():
    graph = {"A": {"B"}, "B": {"A", "C"}}
    assert chain_length("A", graph) == 2
    assert descendants("A", graph) == {"B", "C"}


def test_regras_no_escopo_descartam_codigos_fora_da_matriz():
    rules = [["FGA0138"], ["FGA0313"]]
    scope = {"FGA0312", "FGA0313", "FGA0314"}
    assert scoped_rules(rules, scope) == [["FGA0313"]]


def test_regras_no_escopo_mantem_originais_quando_nenhuma_opcao_esta_nele():
    assert scoped_rules([["EXT0001"]], {"FGA0312"}) == [["EXT0001"]]
    assert scoped_rules(None, {"FGA0312"}) is None


def _legacy_catalog():
    return {
        "FGA0314": CatalogSubject(
            code="FGA0314",
            hours=60,
            unit_id=673,
            prerequisites=[["FGA0138"], ["FGA0313"]],
            corequisites=None,
        )
    }


@pytest.mark.parametrize("kind", ["required", "optional"])
@pytest.mark.parametrize("field", ["prerequisites", "corequisites"])
@pytest.mark.parametrize(
    ("approved", "expected"), [({"EXTERNA"}, []), ({"EXTERNA", "SEM_OFERTA"}, ["ALVO"])]
)
def test_rank_aceita_grupo_fora_da_matriz_apenas_quando_completo(
    kind, field, approved, expected
):
    subject = CatalogSubject(
        code="ALVO", hours=60, unit_id=673, prerequisites=None, corequisites=None
    ).model_copy(update={field: [["DA_MATRIZ"], ["EXTERNA", "SEM_OFERTA"]]})
    curriculum = components_by_code(
        [
            Component(subject_code="ALVO", kind=kind, period=2),
            Component(subject_code="DA_MATRIZ", kind="required", period=1),
        ]
    )
    items = rank(
        catalog={"ALVO": subject},
        offered={"ALVO"},
        curriculum=curriculum,
        completed=set(),
        enrolled=approved,
        unit_id=673,
    )
    assert [item.code for item in items] == expected


def test_grafo_de_dependencias_ignora_pre_requisito_legado():
    assert dependency_graph(_legacy_catalog(), {"FGA0313", "FGA0314"}) == {
        "FGA0313": {"FGA0314"}
    }


@pytest.mark.parametrize(
    ("entry", "active_dates", "historical", "public"),
    [
        ("2026.2", {"2027.1"}, "2019.1", "2027.1"),
        ("2026.2", {"2014.1", "2027.1"}, "2014.1", "2027.1"),
        ("2026.2", set(), "2019.1", "2019.1"),
        ("2010.1", {"2014.1", "2027.1"}, "2014.1", "2027.1"),
    ],
)
def test_matriz_do_turno_por_ingresso_e_no_catalogo(
    entry, active_dates, historical, public
):
    options = [
        SimpleNamespace(
            code=f"5/{i}",
            sigaa_id=i,
            valid_from=term,
            shift="D",
            active=term in active_dates,
        )
        for i, term in enumerate(("2014.1", "2019.1", "2027.1", "2029.1"), 1)
    ]
    options.append(
        SimpleNamespace(
            code="5/5", sigaa_id=5, valid_from="2028.1", shift="N", active=True
        )
    )
    selection = select_curriculum(options, entry, "DIURNO")
    assert selection is not None and selection.valid_from == historical
    latest = select_curriculum(options, entry, "DIURNO", latest_active=True)
    assert latest is not None and latest.valid_from == public
