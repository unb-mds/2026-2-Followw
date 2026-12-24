from sigaa_client import Credentials
from sqlalchemy import select

from api.db.models import DeletionFeedback


def test_salva_motivo_e_comentario_na_exclusao(client, conta, database):
    response = client.request(
        "DELETE", "/me/data", json={"reason": "privacy", "comment": " Por privacidade "}
    )
    assert response.status_code == 204
    with database() as session:
        feedback = session.scalars(select(DeletionFeedback)).one()
        assert feedback.reason == "privacy"
        assert feedback.comment == "Por privacidade"


def test_rejeita_respostas_invalidas(api, cookies, subtests):
    api.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    for body in ({"reason": "invalid"}, {"comment": "a" * 501}):
        with subtests.test(body=body):
            assert api.request("DELETE", "/me/data", json=body).status_code == 422
