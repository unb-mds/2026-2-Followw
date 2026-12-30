from pydantic import SecretStr
from sigaa_client import (
    Credentials,
    EnrollmentUnavailable,
    VacationEnrollmentClassroom,
    VacationEnrollmentOffer,
)

PATH = "/me/enrollments/vacation/restrictions"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))


def _classroom(code: str, restriction: str | None) -> VacationEnrollmentClassroom:
    return VacationEnrollmentClassroom(
        sigaa_id=1,
        subject_sigaa_id=2,
        subject_code=code,
        subject_name="MATÉRIA",
        hours=60,
        number="01",
        semester="2026.4",
        unit="FCTE",
        status="ABERTA",
        restriction=restriction,
    )


def test_lista_so_as_turmas_restritas(api, cookies, stub_sigaa):
    offer = stub_sigaa.vacation_enrollments.list_vacation_classrooms
    offer.return_value = VacationEnrollmentOffer(
        semester="2026.4",
        classrooms=(
            _classroom("FGA0083", None),
            _classroom("FCE0405", "Essa turma está reservada"),
        ),
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.get(PATH)

    assert response.status_code == 200
    assert response.json() == [
        {"code": "FCE0405", "number": "01", "semester": "2026.4"}
    ]
    assert response.headers["cache-control"] == "no-store"


def test_oferta_fechada_retorna_422(api, cookies, stub_sigaa):
    offer = stub_sigaa.vacation_enrollments.list_vacation_classrooms
    offer.side_effect = EnrollmentUnavailable("Fora do período.")
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.get(PATH)
    assert response.status_code == 422
    assert response.json() == {"detail": "Operação de matrícula indisponível no SIGAA."}


def test_restricoes_nao_sao_expostas_via_oauth(api, cookies, stub_sigaa):
    headers = {"Authorization": "Bearer token"}
    assert api.get(PATH).status_code == 401
    assert api.get(PATH, headers=headers).status_code == 403
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    assert api.get(PATH, headers=headers).status_code == 403
    stub_sigaa.created.assert_not_called()
