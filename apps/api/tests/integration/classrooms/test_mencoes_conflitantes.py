from datetime import UTC, datetime, timedelta

import pytest
from httpx import HTTPStatusError, ReadTimeout, Request, Response
from sigaa_client import (
    ClassroomGrade,
    Grade,
    SigaaParseError,
    Transcript,
    TranscriptComponent,
)

from .helpers import (
    ANTIGA,
    ATUAL,
    NO_CACHE,
    _login,
    _mencoes_sincronizadas,
    _mencoes_sincronizadas_em,
)

CONFLITO = ClassroomGrade(
    subject_code="FGA0146",
    semester="2026.2",
    conflicting_grades=frozenset({Grade.SS, Grade.MS}),
)
OUTRA = ClassroomGrade(subject_code="FGA0158", semester="2025.2", grade=Grade.MM)


def _componente(numero, mencao, **campos):
    return TranscriptComponent(
        code="FGA0146",
        semester=campos.get("semestre", "2026.2"),
        classroom_number=numero,
        status=campos.get("situacao", "APR"),
        grade=mencao,
    )


def _historico(turmas, *componentes):
    leitura = turmas.documents.get_transcript
    leitura.side_effect = None
    leitura.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=componentes
    )
    return leitura


@pytest.mark.parametrize("falha_inicial", [False, True])
def test_conflito_usa_numero_da_turma_e_reaproveita_historico_do_login(
    client, turmas, falha_inicial, eventos
):
    segunda = ATUAL.model_copy(update={"id": "CCC", "number": "02"})
    turmas.classrooms.list_classrooms.return_value = [ATUAL, segunda, ANTIGA]
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    leitura = _historico(
        turmas,
        _componente("02", "MS"),
        _componente("01", "SS"),
        _componente("01", "MS", semestre="2025.2"),
        TranscriptComponent(
            code="FGA0158",
            semester="2025.2",
            classroom_number="02",
            status="APR",
            grade="SS",
        ),
    )

    if falha_inicial:
        leitura.side_effect = [
            ReadTimeout("Histórico indisponível"),
            leitura.return_value,
        ]

    _login(client)

    assert {
        (c["semester"], c["number"]): c["grade"]
        for c in client.get("/classrooms?semester=all").json()
    } == {("2026.2", "01"): "SS", ("2026.2", "02"): "MS", ("2025.2", "02"): "MM"}
    (log,) = eventos("sync.task.completed", grade_conflicts=1)
    assert log["resolved_conflicts"] == 1
    assert log["unresolved_conflicts"] == 0
    assert log["task"] == ("sync_transcript" if falha_inicial else "sync_grades")
    assert leitura.await_count == (2 if falha_inicial else 1)
    leitura.assert_awaited_with("251000000")
    turmas.classrooms.list_grades.assert_awaited_once_with()


def test_falha_do_historico_preserva_status_da_origem_no_conflito(
    client, turmas, eventos
):
    turmas.classrooms.list_grades.return_value = [CONFLITO]
    request = Request(
        "GET", "https://sigaa.unb.br/sigaa/verPortalDiscente.do?ticket=segredo"
    )
    turmas.documents.get_transcript.side_effect = HTTPStatusError(
        "indisponível", request=request, response=Response(503, request=request)
    )

    _login(client)

    logs = eventos(
        "sync.task.failed", task="sync_grades", error_type="PendingGradeConflicts"
    )
    assert logs
    for log in logs:
        assert log["origin_status_code"] == 503
        assert log["origin_method"] == "GET"
        assert log["origin_path"] == "/sigaa/verPortalDiscente.do"
        assert "segredo" not in str(log)


@pytest.mark.parametrize("numeros", [(None, "02"), ("02", None)])
def test_conflito_preserva_turma_ausente_e_divergente(client, turmas, eventos, numeros):
    turmas.classrooms.list_grades.return_value = [CONFLITO]
    _historico(turmas, *(_componente(numero, "SS") for numero in numeros))

    _login(client)

    (log,) = eventos("sync.task.completed", task="sync_grades")
    assert log["grade_conflicts"] == log["unresolved_conflicts"] == 1
    assert log["conflict_reasons"] == "classroom_mismatch=1,missing_classroom=1"


def test_conflito_com_apenas_uma_das_duas_turmas_confirmada(client, turmas, eventos):
    segunda = ATUAL.model_copy(update={"id": "CCC", "number": "02"})
    turmas.classrooms.list_classrooms.return_value = [ATUAL, segunda]
    turmas.classrooms.list_grades.return_value = [CONFLITO]
    _historico(turmas, _componente("02", "MM"), _componente("01", "SS"))

    _login(client)

    (log,) = eventos("sync.task.completed", task="sync_grades")
    assert log["grade_conflicts"] == log["unresolved_conflicts"] == 1
    assert log["resolved_conflicts"] == 0
    assert log["conflict_reasons"] == "grade_not_in_report=1"
    assert {
        c["number"]: c["grade"] for c in client.get("/classrooms?semester=all").json()
    } == {"01": "SS", "02": None}


@pytest.mark.parametrize("ordem", [("01", "02"), ("02", "01")])
def test_motivos_do_mesmo_conflito_independem_da_ordem_das_turmas(
    client, turmas, eventos, ordem, monkeypatch
):
    from api.modules.classrooms.repository import ClassroomRepository

    listar = ClassroomRepository.list_by_user_id

    async def ordenar(repo, user_id, **kwargs):
        links = await listar(repo, user_id, **kwargs)
        return sorted(links, key=lambda link: ordem.index(link.row.classroom.number))

    monkeypatch.setattr(ClassroomRepository, "list_by_user_id", ordenar)
    segunda = ATUAL.model_copy(update={"id": "CCC", "number": "02"})
    turmas.classrooms.list_classrooms.return_value = [ATUAL, segunda]
    turmas.classrooms.list_grades.return_value = [CONFLITO]
    _historico(
        turmas,
        _componente("01", "MS"),
        _componente("01", "SS"),
        _componente("02", "MM"),
    )

    _login(client)

    (log,) = eventos("sync.task.completed", task="sync_grades")
    assert log["grade_conflicts"] == log["unresolved_conflicts"] == 1
    assert log["resolved_conflicts"] == 0
    assert log["conflict_reasons"] == "contradictory_grades=1,grade_not_in_report=1"


def test_historico_recuperado_descarta_conflitos_de_relatorio_superado(
    client, turmas, database
):
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    leitura = _historico(turmas, _componente("01", "SS"))

    def ler(matricula):
        if leitura.await_count == 1:
            raise ReadTimeout("Histórico indisponível")
        _mencoes_sincronizadas_em(database, datetime.now(UTC) + timedelta(seconds=1))
        return leitura.return_value

    leitura.side_effect = ler
    _login(client)

    assert leitura.await_count == 2
    assert {
        c["semester"]: c["grade"] for c in client.get("/classrooms?semester=all").json()
    } == {"2026.2": None, "2025.2": "MM"}


@pytest.mark.parametrize(
    "componentes,motivo",
    [
        ((_componente(None, "SS"),), "missing_classroom"),
        ((_componente("02", "MS"),), "classroom_mismatch"),
        ((_componente("01", "MM"),), "grade_not_in_report"),
        ((_componente("01", "MS"), _componente("01", "SS")), "contradictory_grades"),
        ((_componente("01", "SS", situacao="CUMP"),), "no_graded_component"),
        ((_componente("01", "SS", semestre=None),), "incomplete_semester"),
        ((), "transcript_unavailable"),
    ],
)
def test_conflito_sem_confirmacao_preserva_mencao_e_atualiza_as_demais(
    client, turmas, database, componentes, motivo, eventos
):
    turmas.classrooms.list_grades.return_value = [
        ClassroomGrade(subject_code="FGA0146", semester="2026.2", grade=Grade.MI)
    ]
    leitura = _historico(turmas)
    _login(client)
    _mencoes_sincronizadas_em(database, datetime.now(UTC) - timedelta(days=2))
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    leitura.reset_mock()
    if componentes:
        _historico(turmas, *componentes)
    else:
        leitura.side_effect = SigaaParseError("Histórico inválido.")

    _login(client)

    logs = eventos(
        "sync.task.completed" if componentes else "sync.task.failed",
        task="sync_grades",
        grade_conflicts=1,
    )
    assert logs
    for log in logs:
        assert log["resolved_conflicts"] == 0
        assert log["unresolved_conflicts"] == 1
        assert log["conflict_reasons"] == f"{motivo}=1"
    assert leitura.await_count == (1 if componentes else 2)
    if not componentes:
        assert _mencoes_sincronizadas(database) < datetime.now(UTC) - timedelta(days=1)
    assert {
        c["semester"]: c["grade"] for c in client.get("/classrooms?semester=all").json()
    } == {"2026.2": "MI", "2025.2": "MM"}


def test_wrapped_com_conflito_pendente_nao_busca_frequencia(client, turmas, database):
    _historico(turmas)
    _login(client)
    _mencoes_sincronizadas_em(database, None)
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    turmas.documents.get_transcript.side_effect = ReadTimeout("Histórico indisponível")
    turmas.classrooms.get_classroom_frequency.reset_mock()

    assert client.get("/me/wrapped").status_code == 504
    turmas.classrooms.get_classroom_frequency.assert_not_called()


def test_sem_conflito_nao_rele_historico_quando_so_mencoes_vencem(
    client, turmas, database
):
    leitura = _historico(turmas)
    _login(client)
    leitura.reset_mock()
    _mencoes_sincronizadas_em(database, datetime.now(UTC) - timedelta(days=2))
    turmas.classrooms.list_grades.return_value = [OUTRA]

    _login(client)

    leitura.assert_not_awaited()


def test_repete_conflito_quando_so_as_mencoes_venceram(client, turmas, database):
    leitura = _historico(turmas)
    _login(client)
    leitura.reset_mock()
    _mencoes_sincronizadas_em(database, datetime.now(UTC) - timedelta(days=2))
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    _historico(turmas, _componente("01", "SS"))
    leitura.side_effect = [ReadTimeout("Histórico indisponível"), leitura.return_value]

    _login(client)

    assert leitura.await_count == 2
    assert _mencoes_sincronizadas(database) > datetime.now(UTC) - timedelta(minutes=1)
    assert {
        c["semester"]: c["grade"] for c in client.get("/classrooms?semester=all").json()
    } == {"2026.2": "SS", "2025.2": "MM"}


@pytest.mark.parametrize(
    "revalidar", [True, False], ids=["revalidacao_manual", "sem_cache_de_mencoes"]
)
def test_materias_preserva_aprovacoes_e_reagenda_conflito_se_pdf_falhar(
    client, turmas, database, fila, revalidar
):
    _historico(turmas)
    _login(client)
    if not revalidar:
        _mencoes_sincronizadas_em(database, None)
    fila.jobs.clear()
    turmas.classrooms.list_grades.return_value = [CONFLITO, OUTRA]
    leitura = _historico(turmas, _componente("01", "SS"))
    leitura.reset_mock()

    def ler(matricula):
        if not fila.jobs:
            raise ReadTimeout("Histórico indisponível")
        return leitura.return_value

    leitura.side_effect = ler

    response = client.get("/me/subjects", headers=NO_CACHE if revalidar else {})

    assert response.status_code == 200
    assert response.json()["FGA0158"]["status"] == "approved"
    assert "FGA0146" not in response.json()
    assert [step.task for job in fila.jobs for step in job.steps] == ["sync_grades"]
    assert leitura.await_count == 2
    assert client.get("/me/subjects").json()["FGA0146"]["status"] == "approved"
