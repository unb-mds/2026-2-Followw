from api.db.models import Subject
from api.equivalences import effective_equivalences, merge_equivalences
from api.modules.recommendations.ranking import CatalogSubject, Component, rank
from api.schemas import displayed_requirements, requirement_codes


def test_combina_equivalencias_gerais_e_especificas_sem_duplicar_grupos():
    assert merge_equivalences(None, None) is None
    assert merge_equivalences([["CIC0088"]], None) == [["CIC0088"]]
    assert merge_equivalences(None, [["CIC0151"]]) == [["CIC0151"]]
    assert merge_equivalences(
        [["CIC0151"], ["MAT0024", "MAT0025"]],
        [["cic0151"], ["CIC0197"]],
    ) == [["CIC0151"], ["MAT0024", "MAT0025"], ["CIC0197"]]


def test_equivalencias_efetivas_e_requisitos_exibidos_incluem_especificas():
    subject = Subject(
        code="FGA0158",
        name="ORIENTAÇÃO A OBJETOS",
        equivalences=None,
    )
    specific = {"FGA0158": [["CIC0151"], ["CIC0197"]]}
    resolved = effective_equivalences(subject, specific)
    assert resolved == [["CIC0151"], ["CIC0197"]]

    codes = requirement_codes([subject], specific.values())
    assert codes == {"CIC0151", "CIC0197"}

    names = {"CIC0151": "POO ANTIGA", "CIC0197": "TEC PROG"}
    displayed = displayed_requirements(
        subject, names, {"CIC0197"}, equivalences=resolved
    )
    assert displayed["offered_equivalences"] is not None
    assert [[r.code for r in g] for g in displayed["offered_equivalences"]] == [
        ["CIC0197"]
    ]


def test_ranking_considera_equivalencia_especifica_como_cumprida_e_desbloqueia_dependente():
    catalog = {
        "FGA0158": CatalogSubject(
            code="FGA0158",
            hours=60,
            unit_id=None,
            prerequisites=None,
            corequisites=None,
            equivalences=[["CIC0151"]],
        ),
        "FGA0208": CatalogSubject(
            code="FGA0208",
            hours=60,
            unit_id=None,
            prerequisites=[["FGA0158"]],
            corequisites=None,
            equivalences=None,
        ),
    }
    curriculum = {
        "FGA0158": Component(subject_code="FGA0158", period=3, kind="required"),
        "FGA0208": Component(subject_code="FGA0208", period=4, kind="required"),
    }
    ranked = rank(
        catalog=catalog,
        offered={"FGA0158", "FGA0208"},
        curriculum=curriculum,
        completed={"CIC0151"},
        enrolled=set(),
        unit_id=None,
    )
    assert [item.code for item in ranked] == ["FGA0208"]
