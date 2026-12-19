from datetime import UTC, datetime, timedelta

import pytest
from httpx import ReadTimeout
from sigaa_client import (
    ClassroomGrade,
    Grade,
    SigaaParseError,
    Transcript,
    TranscriptComponent,
)

from .helpers import ANTIGA, ATUAL, _login, _mencoes_sincronizadas_em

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
    client, turmas, falha_inicial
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
    assert leitura.await_count == (2 if falha_inicial else 1)
    leitura.assert_awaited_with("251000000")
    turmas.classrooms.list_grades.assert_awaited_once_with()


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
    "componentes",
    [
        (_componente(None, "SS"),),
        (_componente("02", "MS"),),
        (_componente("01", "MM"),),
        (_componente("01", "MS"), _componente("01", "SS")),
        (_componente("01", "SS", situacao="CUMP"),),
        (),
    ],
)
def test_conflito_sem_confirmacao_preserva_mencao_e_atualiza_as_demais(
    client, turmas, database, componentes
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

    leitura.assert_awaited_once_with("251000000")
    assert {
        c["semester"]: c["grade"] for c in client.get("/classrooms?semester=all").json()
    } == {"2026.2": "MI", "2025.2": "MM"}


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
