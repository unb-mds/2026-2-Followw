from sigaa_client import Grade

from api.db.models import UserCompletedSubject

SUBJECTS_URL = "/me/subjects"


def _fulfill(scene, *codes):
    with scene.db.begin() as session:
        for code in codes:
            session.add(
                UserCompletedSubject(
                    status="CUMP", user_id=scene.user_id, subject_code=code
                )
            )


def test_aprovadas_nas_turmas_e_cumpridas_no_historico_com_carga_horaria(scene):
    scene.subject("APR", hours=90)
    scene.history("APR", grade=Grade.MM)
    scene.subject("CUM", hours=30)
    scene.subject("AMBAS")
    scene.history("AMBAS", grade=Grade.SS)
    _fulfill(scene, "CUM", "AMBAS")

    response = scene.client.get(SUBJECTS_URL)

    assert response.status_code == 200
    assert response.json() == {
        "AMBAS": {"status": "approved", "hours": 60},
        "APR": {"status": "approved", "hours": 90},
        "CUM": {"status": "fulfilled", "hours": 30},
    }


def test_reprovacoes_matriculas_e_tentativas_sem_mencao_nao_contam(scene):
    scene.history("REP", grade=Grade.MI)
    scene.history("CUR", enrolled=True, term="2026.2")
    scene.history("SEM", term="2020.1")
    scene.history("INVALIDO", grade=Grade.SS, term="invalid")
    scene.history("OUTRO", grade=Grade.SS, own=False)

    assert scene.client.get(SUBJECTS_URL).json() == {}
