from api.db.models import Subject
from api.equivalences import (
    effective_equivalences,
    merge_equivalences,
)
from api.modules.recommendations.ranking import CatalogSubject, Component, rank
from api.schemas import (
    RequirementOffers,
    SubjectReference,
    displayed_requirements,
    requirement_codes,
)


def test_combina_equivalencias_gerais_e_especificas_com_e_ou_sem_duplicar():
    assert merge_equivalences(None, None) is None
    assert merge_equivalences([["CIC0088"]], None) == [["CIC0088"]]
    assert merge_equivalences(None, [["MAT0038"]]) == [["MAT0038"]]
    assert merge_equivalences(
        [["MAT0035"], ["MAT0036", "MAT0037"]],
        [["mat0035"], ["MAT0037", "MAT0036"], ["MAT0038"]],
    ) == [["MAT0035"], ["MAT0036", "MAT0037"], ["MAT0038"]]


def test_md2_varia_entre_curriculos_ausencia_de_curriculo_e_equivalencia_geral():
    md2 = Subject(
        code="FGA0108",
        name="MATEMÁTICA DISCRETA 2",
        equivalences=[["CIC0999"]],
    )
    software_2017 = {
        "FGA0108": [["MAT0035"], ["MAT0036"], ["MAT0037"], ["MAT0038"]],
    }
    software_2024 = {"FGA0108": [["MAT0038"]]}
    outro_curriculo: dict[str, list[list[str]]] = {}

    assert effective_equivalences(md2, software_2017) == [
        ["CIC0999"],
        ["MAT0035"],
        ["MAT0036"],
        ["MAT0037"],
        ["MAT0038"],
    ]
    assert effective_equivalences(md2, software_2024) == [["CIC0999"], ["MAT0038"]]
    assert effective_equivalences(md2, outro_curriculo) == [["CIC0999"]]

    codes = requirement_codes([md2], software_2024.values())
    assert codes == {"CIC0999", "MAT0038"}

    names = {"CIC0999": "GERAL", "MAT0038": "TEORIA DOS NÚMEROS"}
    displayed = displayed_requirements(
        md2,
        {code: SubjectReference(code=code, name=name) for code, name in names.items()},
        RequirementOffers(recent=set(), semester={"MAT0038"}),
        specific_equivalences=software_2024["FGA0108"],
    )
    assert displayed["offered_specific_equivalences"] is not None
    assert [
        [r.code for r in g] for g in displayed["offered_specific_equivalences"]
    ] == [["MAT0038"]]


def test_ranking_md2_respeita_equivalencia_especifica_e_direcao_da_regra():
    catalog_com_especifica = {
        "FGA0108": CatalogSubject(
            code="FGA0108",
            hours=60,
            unit_id=None,
            prerequisites=None,
            corequisites=None,
            equivalences=[["MAT0038"]],
        ),
        "FGA0124": CatalogSubject(
            code="FGA0124",
            hours=60,
            unit_id=None,
            prerequisites=[["FGA0108"]],
            corequisites=None,
            equivalences=None,
        ),
        "MAT0038": CatalogSubject(
            code="MAT0038",
            hours=60,
            unit_id=None,
            prerequisites=None,
            corequisites=None,
            equivalences=None,
        ),
    }
    curriculum = {
        "FGA0108": Component(subject_code="FGA0108", period=2, kind="required"),
        "FGA0124": Component(subject_code="FGA0124", period=3, kind="required"),
        "MAT0038": Component(subject_code="MAT0038", period=0, kind="optional"),
    }

    # Cumprir MAT0038 cobre MD2 (FGA0108) e desbloqueia FGA0124.
    ranked = rank(
        catalog=catalog_com_especifica,
        offered={"FGA0108", "FGA0124"},
        curriculum=curriculum,
        completed={"MAT0038"},
        enrolled=set(),
        unit_id=None,
    )
    assert [item.code for item in ranked] == ["FGA0124"]

    # Direção preservada: cumprir FGA0108 não cobre MAT0038.
    ranked_reverso = rank(
        catalog=catalog_com_especifica,
        offered={"MAT0038"},
        curriculum=curriculum,
        completed={"FGA0108"},
        enrolled=set(),
        unit_id=None,
    )
    assert [item.code for item in ranked_reverso] == ["MAT0038"]
