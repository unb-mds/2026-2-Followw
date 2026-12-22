from datetime import datetime
from io import BytesIO
from unittest.mock import AsyncMock

from pydantic import SecretStr
from pypdf import PdfReader
from sigaa_client import (
    Credentials,
    EnrollmentReceipt,
    EnrollmentReceiptClassroom,
    EnrollmentRejected,
    EnrollmentRejectionReason,
    EnrollmentUnavailable,
    SummerEnrollmentClassroom,
    SummerEnrollmentOffer,
    SummerEnrollmentReceipt,
    SummerEnrollmentReceiptClassroom,
)

PATH = "/me/enrollments"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))
MDS = {"code": "FGA0138", "number": "02", "semester": "2026.4"}
MDS_T03 = {"code": "FGA0138", "number": "03", "semester": "2026.4"}
OUTRA = {"code": "FCTE0001", "number": "01", "semester": "2026.4"}


def _summer_classroom(
    sigaa_id: int, code: str, number: str, *, requested: bool = False
) -> SummerEnrollmentClassroom:
    return SummerEnrollmentClassroom(
        sigaa_id=sigaa_id,
        subject_sigaa_id=1000 + sigaa_id,
        subject_code=code,
        subject_name=f"DISCIPLINA {code}",
        hours=60,
        number=number,
        semester="2026.4",
        unit="FCTE",
        status="ABERTA",
        requested=requested,
        can_enroll=not requested,
        can_remove=requested,
    )


def _offer() -> SummerEnrollmentOffer:
    return SummerEnrollmentOffer(
        semester="2026.4",
        classrooms=(
            _summer_classroom(101, "FGA0138", "02", requested=True),
            _summer_classroom(102, "FGA0138", "03"),
            _summer_classroom(103, "FCTE0001", "01"),
        ),
    )


def test_solicita_matricula_de_ferias_no_sigaa(api, cookies, stub_sigaa):
    stub_sigaa.enrollments.list_summer_classrooms = AsyncMock(return_value=_offer())
    stub_sigaa.enrollments.request_summer_enrollment = AsyncMock(
        return_value="Operação realizada com sucesso!"
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.post(PATH, json={"classrooms": [MDS_T03, OUTRA]})

    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["classrooms"] == [MDS_T03, OUTRA]
    assert datetime.fromisoformat(response.json()["submitted_at"]).tzinfo is not None
    assert stub_sigaa.enrollments.request_summer_enrollment.await_count == 2
    stub_sigaa.enrollments.request_summer_enrollment.assert_any_await(
        102, "senha", accept_terms=True
    )
    stub_sigaa.enrollments.request_summer_enrollment.assert_any_await(
        103, "senha", accept_terms=True
    )


def test_atualiza_matricula_removendo_antes_de_solicitar(api, cookies, stub_sigaa):
    order: list[tuple[str, int]] = []

    async def remove(sigaa_id: int) -> str:
        order.append(("remove", sigaa_id))
        return "Solicitação de Matrícula removido(a) com sucesso."

    async def request(sigaa_id: int, password: str, *, accept_terms: bool) -> str:
        order.append(("request", sigaa_id))
        return "Operação realizada com sucesso!"

    stub_sigaa.enrollments.list_summer_classrooms = AsyncMock(return_value=_offer())
    stub_sigaa.enrollments.remove_summer_enrollment = AsyncMock(side_effect=remove)
    stub_sigaa.enrollments.request_summer_enrollment = AsyncMock(side_effect=request)
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.post(PATH, json={"classrooms": [MDS_T03], "removed": [MDS]})

    assert response.status_code == 201
    assert response.json()["classrooms"] == [MDS_T03]
    assert response.json()["removed"] == [MDS]
    assert order == [("remove", 101), ("request", 102)]

    igual = {"classrooms": [MDS], "removed": [MDS]}
    assert api.post(PATH, json=igual).status_code == 422


def test_recusa_matricula_em_semestre_regular(api, cookies, stub_sigaa):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    regular = {**MDS, "semester": "2027.1"}

    response = api.post(PATH, json={"classrooms": [regular]})

    assert response.status_code == 422
    stub_sigaa.created.assert_not_called()


def test_turma_ausente_na_oferta_retorna_404(api, cookies, stub_sigaa):
    stub_sigaa.enrollments.list_summer_classrooms = AsyncMock(return_value=_offer())
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    ausente = {"code": "FGA9999", "number": "01", "semester": "2026.4"}
    response = api.post(PATH, json={"classrooms": [ausente]})

    assert response.status_code == 404


def test_recusa_do_sigaa_nao_vaza_dados_do_discente(api, cookies, stub_sigaa):
    stub_sigaa.enrollments.list_summer_classrooms = AsyncMock(return_value=_offer())
    stub_sigaa.enrollments.request_summer_enrollment = AsyncMock(
        side_effect=EnrollmentRejected(
            EnrollmentRejectionReason.SCHEDULE_CONFLICT,
            "Choque de horários do discente FULANO 251000000",
        )
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.post(PATH, json={"classrooms": [OUTRA]})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "choque" in detail.lower()
    assert "FULANO" not in detail
    assert "251000000" not in detail


def test_baixa_comprovante_real_de_ferias_em_pdf(api, cookies, stub_sigaa):
    stub_sigaa.enrollments.get_summer_enrollment_receipt = AsyncMock(
        return_value=SummerEnrollmentReceipt(
            semester="2026.4",
            verification_code="6e016f58e7",
            classrooms=(
                SummerEnrollmentReceiptClassroom(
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

    response = api.post(f"{PATH}/receipt")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "no-store"
    assert "comprovante-matricula.pdf" in response.headers["content-disposition"]
    (page,) = PdfReader(BytesIO(response.content), strict=True).pages
    text = page.extract_text()
    assert "2026.4" in text
    assert "6e016f58e7" in text
    assert "FGA0083" in text


def test_comprovante_usa_regular_quando_ferias_indisponivel(api, cookies, stub_sigaa):
    stub_sigaa.enrollments.get_summer_enrollment_receipt = AsyncMock(
        side_effect=EnrollmentUnavailable("Sem matrícula de férias.")
    )
    stub_sigaa.enrollments.get_enrollment_receipt = AsyncMock(
        return_value=EnrollmentReceipt(
            number="432199",
            semester="2026.2",
            classrooms=(
                EnrollmentReceiptClassroom(
                    subject_code="FGA0312",
                    subject_name="METODOS DE DESENVOLVIMENTO DE SOFTWARE",
                    number="01",
                    status="DEFERIDA",
                ),
            ),
        )
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = api.post(f"{PATH}/receipt")

    assert response.status_code == 200
    (page,) = PdfReader(BytesIO(response.content), strict=True).pages
    text = page.extract_text()
    assert "432199" in text
    assert "FGA0312" in text


def test_matricula_exige_login(api):
    assert api.post(PATH, json={"classrooms": [MDS]}).status_code == 401
    assert api.post(f"{PATH}/receipt").status_code == 401


def test_oauth_e_bloqueado_nas_rotas_de_matricula(api, cookies, stub_sigaa):
    headers = {"Authorization": "Bearer token-oauth"}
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
