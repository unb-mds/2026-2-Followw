import pytest
from pydantic import SecretStr
from sigaa_client import (
    Credentials,
    EnrollmentNotFound,
    EnrollmentProcessing,
    EnrollmentUnavailable,
)

from api.db.models import User

PATH = "/me/enrollments"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))
VACATION = "<html><body>Atestado de Matrícula</body></html>"
REGULAR = "<html><body>Comprovante N° 432199</body></html>"


@pytest.fixture
def janela_de_ferias(monkeypatch):
    def set_semester(semester):
        monkeypatch.setattr(
            "api.modules.enrollments.service.vacation_receipt_semester",
            lambda: semester,
        )

    return set_semester


def test_emite_o_comprovante_de_ferias_em_html(
    client, cookies, stub_sigaa, janela_de_ferias
):
    emit = stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt_html
    emit.return_value = VACATION
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    janela_de_ferias("2026.4")

    response = client.post(f"{PATH}/receipt")

    assert response.status_code == 200
    assert response.text == VACATION
    assert response.headers["content-type"] == "text/html; charset=utf-8"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-security-policy"] == "sandbox"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "set-cookie" in response.headers
    emit.assert_awaited_once_with(CREDENTIALS.registration)


def test_comprovante_usa_matricula_atual_para_quem_trocou_de_curso(
    client, database, cookies, stub_sigaa, janela_de_ferias
):
    with database() as session:
        session.add(
            User(
                registration="252000000",
                old_registration=CREDENTIALS.registration,
                name="Discente",
            )
        )
        session.commit()
    vacation = stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt_html
    regular = stub_sigaa.enrollments.get_enrollment_receipt_html
    vacation.return_value = VACATION
    regular.return_value = REGULAR
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    janela_de_ferias("2026.4")
    assert client.post(f"{PATH}/receipt").status_code == 200
    vacation.assert_awaited_once_with("252000000")

    janela_de_ferias(None)
    assert client.post(f"{PATH}/receipt").status_code == 200
    regular.assert_awaited_once_with("252000000")


def test_sem_matricula_na_janela_de_ferias_nao_emite_o_regular_antigo(
    client, cookies, stub_sigaa, janela_de_ferias
):
    unavailable = EnrollmentNotFound("Sem matrícula de férias.")
    enrollments = stub_sigaa.enrollments
    vacation = stub_sigaa.vacation_enrollments
    vacation.get_vacation_enrollment_receipt.side_effect = unavailable
    vacation.get_vacation_enrollment_receipt_html.side_effect = unavailable
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    janela_de_ferias("2026.4")

    empty = client.get(f"{PATH}/vacation")

    assert empty.status_code == 200
    assert empty.json() == {"semester": "2026.4", "classrooms": []}
    assert client.post(f"{PATH}/receipt").status_code == 422
    enrollments.get_enrollment_receipt_html.assert_not_awaited()


def test_indisponibilidade_na_janela_de_ferias_nao_vira_lista_vazia(
    client, cookies, stub_sigaa, janela_de_ferias, eventos
):
    janela_de_ferias("2026.4")
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    vacation = stub_sigaa.vacation_enrollments
    vacation.get_vacation_enrollment_receipt.side_effect = EnrollmentUnavailable(
        "Serviço temporariamente indisponível."
    )
    assert client.get(f"{PATH}/vacation").status_code == 422
    assert eventos(
        "request.completed", sigaa_message="Serviço temporariamente indisponível."
    )


def test_processamento_de_matriculas_retorna_409_sem_logar_sigaa_message(
    client, cookies, stub_sigaa, janela_de_ferias, eventos
):
    janela_de_ferias("2026.4")
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    erro = EnrollmentProcessing(
        "Não é possível emitir o comprovante no momento. "
        "Por favor aguarde até o fim do processamento das matrículas."
    )
    stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt.side_effect = erro
    stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt_html.side_effect = (
        erro
    )

    consulta = client.get(f"{PATH}/vacation")
    impressao = client.post(f"{PATH}/receipt")

    assert consulta.status_code == 409
    assert impressao.status_code == 409
    assert "processando as matrículas" in consulta.json()["detail"].lower()
    logs = eventos("request.completed", reason="enrollment_processing")
    assert len(logs) == 2
    assert all("sigaa_message" not in log for log in logs)


def test_fora_da_janela_de_ferias_emite_o_comprovante_regular(
    client, cookies, stub_sigaa, janela_de_ferias
):
    unavailable = EnrollmentNotFound("Sem matrícula de férias.")
    enrollments = stub_sigaa.enrollments
    vacation = stub_sigaa.vacation_enrollments
    vacation.get_vacation_enrollment_receipt.side_effect = unavailable
    vacation.get_vacation_enrollment_receipt_html.return_value = VACATION
    enrollments.get_enrollment_receipt_html.return_value = REGULAR
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    janela_de_ferias(None)

    assert client.get(f"{PATH}/vacation").status_code == 422
    response = client.post(f"{PATH}/receipt")

    assert response.status_code == 200
    assert response.text == REGULAR
    vacation.get_vacation_enrollment_receipt_html.assert_not_awaited()
    enrollments.get_enrollment_receipt_html.assert_awaited_once_with(
        CREDENTIALS.registration
    )
