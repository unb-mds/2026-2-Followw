from datetime import datetime

from pydantic import SecretStr
from sigaa_client import (
    Credentials,
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    EnrollmentRejectionReason,
    VacationEnrollmentReceipt,
    VacationEnrollmentReceiptClassroom,
)

PATH = "/me/enrollments"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))
MDS = {"code": "FGA0138", "number": "02", "semester": "2026.4"}
MDS_T03 = {"code": "FGA0138", "number": "03", "semester": "2026.4"}
OUTRA = {"code": "FCTE0001", "number": "01", "semester": "2026.4"}


async def _confirmations(*results):
    for result in results:
        if isinstance(result, Exception):
            raise result
        yield result


def test_solicita_matricula_de_ferias_no_sigaa(api, cookies, stub_sigaa, eventos):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(1, 2)
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = api.post(PATH, json={"classrooms": [MDS_T03, OUTRA]})
    assert response.status_code == 201
    steps = eventos("enrollment.step.completed")
    assert [step["step_count"] for step in steps] == [1, 2]
    assert all(step["duration_ms"] >= 0 for step in steps)
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["classrooms"] == [MDS_T03, OUTRA]
    assert datetime.fromisoformat(response.json()["submitted_at"]).tzinfo is not None
    submit.assert_called_once_with(
        [],
        [("FGA0138", "3", "2026.4"), ("FCTE0001", "1", "2026.4")],
        "senha",
        accept_terms=True,
    )


def test_troca_interrompida_informa_retirada_confirmada(api, cookies, stub_sigaa):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(
        1, EnrollmentRejected(EnrollmentRejectionReason.SCHEDULE_CONFLICT, "FULANO")
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = api.post(PATH, json={"classrooms": [MDS_T03], "removed": [MDS]})
    assert response.status_code == 200
    data = response.json()
    assert data["removed"] == [MDS] and not data["classrooms"]
    assert "choque" in data["partial_error"].lower()
    assert "FULANO" not in response.text


def test_valida_lote_antes_do_login(api, cookies, stub_sigaa):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    for data in [
        {"removed": [MDS, MDS]},
        {"removed": [MDS], "classrooms": [{**MDS, "number": " 2 "}]},
        {
            "removed": [MDS],
            "classrooms": [{**OUTRA, "code": f"FGA{n:04}"} for n in range(20)],
        },
    ]:
        assert api.post(PATH, json=data).status_code == 422
    stub_sigaa.created.assert_not_called()


def test_recusa_matricula_em_semestre_regular(api, cookies, stub_sigaa):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    regular = {**MDS, "semester": "2027.1"}

    response = api.post(PATH, json={"classrooms": [regular]})

    assert response.status_code == 422
    stub_sigaa.created.assert_not_called()


def test_turma_ausente_na_oferta_retorna_404(api, cookies, stub_sigaa):
    stub_sigaa.vacation_enrollments.change_vacation_enrollment.return_value = (
        _confirmations(EnrollmentClassroomNotFound())
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    ausente = {"code": "FGA9999", "number": "01", "semester": "2026.4"}
    response = api.post(PATH, json={"classrooms": [ausente]})

    assert response.status_code == 404


def test_recusa_do_sigaa_nao_vaza_dados_do_discente(api, cookies, stub_sigaa):
    stub_sigaa.vacation_enrollments.change_vacation_enrollment.return_value = (
        _confirmations(
            EnrollmentRejected(
                EnrollmentRejectionReason.SCHEDULE_CONFLICT,
                "Choque de horários do discente FULANO 251000000",
            )
        )
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.post(PATH, json={"classrooms": [OUTRA]})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "choque" in detail.lower()
    assert "FULANO" not in detail
    assert "251000000" not in detail


def test_consulta_a_situacao_das_turmas_de_ferias(api, cookies, stub_sigaa):
    stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt.return_value = (
        VacationEnrollmentReceipt(
            semester="2026.4",
            verification_code="6e016f58e7",
            classrooms=(
                VacationEnrollmentReceiptClassroom(
                    subject_code="FGA0083",
                    subject_name="APRENDIZADO DE MAQUINA",
                    number="01",
                    status="EM ESPERA",
                    schedule="4M12345",
                    room="FCTE - MOCAP",
                ),
            ),
        )
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    summary = api.get(f"{PATH}/vacation")

    assert summary.status_code == 200
    assert summary.json()["classrooms"][0]["status"] == "EM ESPERA"
    assert "verification_code" not in summary.json()
    assert summary.headers["cache-control"] == "no-store"


def test_matricula_exige_login(api):
    assert api.get(f"{PATH}/vacation").status_code == 401
    assert api.post(PATH, json={"classrooms": [MDS]}).status_code == 401
    assert api.post(f"{PATH}/receipt").status_code == 401


def test_oauth_e_bloqueado_nas_rotas_de_matricula(api, cookies, stub_sigaa):
    headers = {"Authorization": "Bearer token-oauth"}
    assert api.get(f"{PATH}/vacation", headers=headers).status_code == 403
    assert (
        api.post(PATH, json={"classrooms": [MDS]}, headers=headers).status_code == 403
    )
    assert api.post(f"{PATH}/receipt", headers=headers).status_code == 403

    # Mesmo com cookies presentes, qualquer requisição com Authorization é recusada.
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    assert (
        api.post(PATH, json={"classrooms": [MDS]}, headers=headers).status_code == 403
    )
    assert api.post(f"{PATH}/receipt", headers=headers).status_code == 403
    stub_sigaa.created.assert_not_called()

    schema = api.get("/openapi.json").json()
    for path in ("/me/enrollments", "/me/enrollments/receipt"):
        operation = schema["paths"][path]["post"]
        assert "x-oauth-scope" not in operation


def test_recusa_turmas_invalidas(api, cookies, subtests):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    cases = {
        "sem turmas": [],
        "matéria repetida": [MDS, {**MDS, "number": "03"}],
        "código inválido": [{**MDS, "code": "fga138"}],
        "semestre inválido": [{**MDS, "semester": "2027"}],
        "campo desconhecido": [{**MDS, "room": "S9"}],
        "turmas demais": [{**MDS, "code": f"FGA{n:04}"} for n in range(21)],
    }
    for name, classrooms in cases.items():
        with subtests.test(name):
            response = api.post(PATH, json={"classrooms": classrooms})
            assert response.status_code == 422
