from datetime import UTC, datetime

import pytest
from pydantic import SecretStr
from sigaa_client import (
    AuthenticationFailed,
    Credentials,
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    EnrollmentRejectionReason,
    VacationEnrollmentReceipt,
    VacationEnrollmentReceiptClassroom,
)
from sqlalchemy import select

from api.db.models import User

PATH = "/me/enrollments"
CREDENTIALS = Credentials(registration="251000000", password=SecretStr("senha"))
MDS = {"code": "FGA0138", "number": "02", "semester": "2026.4"}
MDS_T03 = {"code": "FGA0138", "number": "03", "semester": "2026.4"}
OUTRA = {"code": "FCTE0001", "number": "01", "semester": "2026.4"}
TERCEIRA = {"code": "FCTE0002", "number": "01", "semester": "2026.4"}


async def _confirmations(*results):
    for result in results:
        if isinstance(result, Exception):
            raise result
        yield result


def _salvar_usuario(database, *, status: str | None = "active") -> None:
    with database() as session:
        session.add(
            User(
                registration=CREDENTIALS.registration,
                name="Discente",
                status=status,
                classrooms_synced_at=datetime(2026, 12, 22, 12, tzinfo=UTC),
            )
        )
        session.commit()


def test_solicita_matricula_de_ferias_no_sigaa(
    client, database, cookies, stub_sigaa, eventos
):
    _salvar_usuario(database)
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(1, 2)
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = client.post(PATH, json={"classrooms": [MDS_T03, OUTRA]})
    assert response.status_code == 201
    (request,) = eventos("request.completed", status_code=201)
    (lock,) = eventos("sigaa.lock.released")
    assert lock["request_id"] == request["request_id"]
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
    with database() as session:
        user = session.scalar(
            select(User).where(User.registration == CREDENTIALS.registration)
        )
        assert user is not None and user.classrooms_synced_at is None


def test_troca_interrompida_informa_retirada_confirmada(client, cookies, stub_sigaa):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(
        1, EnrollmentRejected(EnrollmentRejectionReason.SCHEDULE_CONFLICT, "FULANO")
    )
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    response = client.post(PATH, json={"classrooms": [MDS_T03], "removed": [MDS]})
    assert response.status_code == 200
    data = response.json()
    assert data["removed"] == [MDS] and not data["classrooms"]
    assert "choque" in data["partial_error"].lower()
    assert "FULANO" not in response.text


def test_lote_parcial_com_retirada_e_adicao_confirmadas(client, cookies, stub_sigaa):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(
        1,
        2,
        EnrollmentRejected(EnrollmentRejectionReason.MISSING_PREREQUISITE, "FULANO"),
    )
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = client.post(
        PATH, json={"removed": [MDS], "classrooms": [OUTRA, TERCEIRA]}
    )

    assert response.status_code == 200
    data = response.json()
    assert data["removed"] == [MDS]
    assert data["classrooms"] == [OUTRA]
    assert "pré-requisitos" in data["partial_error"].lower()
    assert data["session_expired"] is False


def test_falha_de_autenticacao_antes_da_primeira_confirmacao_retorna_401(
    client, cookies, stub_sigaa
):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(AuthenticationFailed("senha alterada"))
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = client.post(PATH, json={"classrooms": [MDS]})

    assert response.status_code == 401
    assert "set-cookie" in response.headers


def test_falha_de_autenticacao_parcial_preserva_confirmacoes_e_limpa_cookies(
    client, database, cookies, stub_sigaa
):
    _salvar_usuario(database)
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(1, AuthenticationFailed("senha alterada"))
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = client.post(PATH, json={"removed": [MDS], "classrooms": [OUTRA]})

    assert response.status_code == 200
    assert response.json()["removed"] == [MDS]
    assert response.json()["classrooms"] == []
    assert "expirou" in response.json()["partial_error"].lower()
    assert response.json()["session_expired"] is True
    headers = response.headers.get_list("set-cookie")
    assert len(headers) == 2 and all("Max-Age=0" in header for header in headers)
    with database() as session:
        user = session.scalar(
            select(User).where(User.registration == CREDENTIALS.registration)
        )
        assert user is not None and user.classrooms_synced_at is None


def test_repassa_accept_terms_false_para_o_sigaa(client, cookies, stub_sigaa):
    submit = stub_sigaa.vacation_enrollments.change_vacation_enrollment
    submit.return_value = _confirmations(
        EnrollmentRejected(EnrollmentRejectionReason.TERMS_NOT_ACCEPTED)
    )
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    recusada = client.post(PATH, json={"classrooms": [MDS], "accept_terms": False})
    assert recusada.status_code == 422
    assert "termos" in recusada.json()["detail"].lower()
    submit.assert_called_with(
        [], [("FGA0138", "2", "2026.4")], "senha", accept_terms=False
    )

    submit.return_value = _confirmations(1)
    retirada = client.post(PATH, json={"removed": [MDS], "accept_terms": False})
    assert retirada.status_code == 201
    assert retirada.json()["removed"] == [MDS]


def test_discente_inativo_e_bloqueado_antes_do_sigaa(
    client, database, cookies, stub_sigaa
):
    _salvar_usuario(database, status="canceled")
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = client.post(PATH, json={"classrooms": [MDS]})

    assert response.status_code == 422
    assert "ativos" in response.json()["detail"].lower()
    stub_sigaa.created.assert_not_called()


def test_turma_ausente_na_oferta_retorna_404(client, cookies, stub_sigaa):
    stub_sigaa.vacation_enrollments.change_vacation_enrollment.return_value = (
        _confirmations(EnrollmentClassroomNotFound())
    )
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    ausente = {"code": "FGA9999", "number": "01", "semester": "2026.4"}
    response = client.post(PATH, json={"classrooms": [ausente]})

    assert response.status_code == 404


@pytest.mark.parametrize(
    ("motivo", "mensagem"),
    [
        (EnrollmentRejectionReason.SCHEDULE_CONFLICT, "choque"),
        (
            EnrollmentRejectionReason.VACATION_ALREADY_TAKEN,
            "já cursou uma turma de férias",
        ),
    ],
)
def test_recusa_do_sigaa_nao_vaza_dados_do_discente(
    client, cookies, stub_sigaa, motivo, mensagem
):
    stub_sigaa.vacation_enrollments.change_vacation_enrollment.return_value = (
        _confirmations(
            EnrollmentRejected(motivo, "Recusa para o discente FULANO 251000000")
        )
    )
    client.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    response = client.post(PATH, json={"classrooms": [OUTRA]})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert mensagem in detail.lower()
    assert "FULANO" not in detail
    assert "251000000" not in detail


def test_consulta_a_situacao_das_turmas_de_ferias(api, cookies, stub_sigaa, eventos):
    casos = [
        ("EM ESPERA", "pending"),
        ("EM PROCESSAMENTO", "pending"),
        ("MATRICULADO(A)", "accepted"),
        ("DEFERIDA", "accepted"),
        ("DEFERIDO(A)", "accepted"),
        ("INDEFERIDA", "denied"),
        ("INDEFERIDO", "denied"),
        ("INDEFERIDO(A)", "denied"),
        ("Matrícula  solicitada", "pending"),
        ("EM ANÁLISE", "unknown"),
        ("em  análise", "unknown"),
        ("251000000", "unknown"),
    ]
    stub_sigaa.vacation_enrollments.get_vacation_enrollment_receipt.return_value = (
        VacationEnrollmentReceipt(
            semester="2026.4",
            verification_code="6e016f58e7",
            classrooms=tuple(
                VacationEnrollmentReceiptClassroom(
                    subject_code="FGA0083",
                    subject_name="Disciplina",
                    number=str(i),
                    status=bruto,
                    schedule="4M12345",
                    room="FCTE - MOCAP",
                )
                for i, (bruto, _) in enumerate(casos, 1)
            ),
        )
    )
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))

    summary = api.get(f"{PATH}/vacation")

    assert summary.status_code == 200
    rows = summary.json()["classrooms"]
    assert [row["status"] for row in rows] == [esperado for _, esperado in casos]
    assert rows[0]["schedule"] == "4M12345"
    assert rows[0]["room"] == "FCTE - MOCAP"
    assert "verification_code" not in summary.json()
    assert summary.headers["cache-control"] == "no-store"
    (aviso,) = eventos("enrollment.unknown_receipt_status", level="WARNING")
    assert aviso["receipt_statuses"] == "EM ANALISE, [omitido]"


def test_matricula_exige_login(api):
    assert api.get(f"{PATH}/vacation").status_code == 401
    assert api.get(f"{PATH}/vacation/restrictions").status_code == 401
    assert api.post(PATH, json={"classrooms": [MDS]}).status_code == 401
    assert api.post(f"{PATH}/receipt").status_code == 401


def test_oauth_e_bloqueado_nas_rotas_de_matricula(api, cookies, stub_sigaa):
    headers = {"Authorization": "Bearer token-oauth"}
    assert api.get(f"{PATH}/vacation", headers=headers).status_code == 403
    assert api.get(f"{PATH}/vacation/restrictions", headers=headers).status_code == 403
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
    for method, path in (
        ("post", "/me/enrollments"),
        ("post", "/me/enrollments/receipt"),
        ("get", "/me/enrollments/vacation"),
        ("get", "/me/enrollments/vacation/restrictions"),
    ):
        assert "x-oauth-scope" not in schema["paths"][path][method]


def test_recusa_lotes_invalidos_antes_do_login(api, cookies, stub_sigaa, subtests):
    api.cookies.update(cookies(access="app14~WEB", refresh=CREDENTIALS))
    cases = {
        "sem turmas": {"classrooms": []},
        "matéria repetida": {"classrooms": [MDS, {**MDS, "number": "03"}]},
        "retirada repetida": {"removed": [MDS, MDS]},
        "mesma turma com zero à esquerda": {
            "removed": [MDS],
            "classrooms": [{**MDS, "number": " 2 "}],
        },
        "semestre regular": {"classrooms": [{**MDS, "semester": "2027.1"}]},
        "semestres diferentes": {
            "removed": [MDS],
            "classrooms": [{**OUTRA, "semester": "2027.4"}],
        },
        "código inválido": {"classrooms": [{**MDS, "code": "fga138"}]},
        "semestre inválido": {"classrooms": [{**MDS, "semester": "2027"}]},
        "campo desconhecido": {"classrooms": [{**MDS, "room": "S9"}]},
        "turmas demais": {
            "classrooms": [{**MDS, "code": f"FGA{n:04}"} for n in range(21)]
        },
        "operações demais no total": {
            "removed": [MDS],
            "classrooms": [{**OUTRA, "code": f"FGA{n:04}"} for n in range(20)],
        },
    }
    for name, body in cases.items():
        with subtests.test(name):
            assert api.post(PATH, json=body).status_code == 422
    stub_sigaa.created.assert_not_called()
