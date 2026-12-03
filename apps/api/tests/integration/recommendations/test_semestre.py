from api.db.models import Classroom

from .helpers import codes


def test_recomendadas_seguem_o_semestre_escolhido(scene):
    scene.subject("REGULAR", kind="required", period=1)
    scene.subject("VERAO", offer=False, kind="required", period=1)
    with scene.db.begin() as session:
        session.add(Classroom(subject_code="VERAO", number="01", semester="2026.4"))
        session.add(Classroom(subject_code="REGULAR", number="01", semester="2027.1"))
    assert codes(scene.get()) == ["REGULAR"]
    assert codes(scene.get(params={"semester": "2026.4"})) == ["VERAO"]
