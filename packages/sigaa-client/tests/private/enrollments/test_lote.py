import pytest

from sigaa_client import (
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    SigaaParseError,
)
from sigaa_client import EnrollmentRejectionReason as Reason
from sigaa_client.private.vacation_enrollments import VacationEnrollments

from .helpers import (
    _CONFIRM_OK_HTML,
    _REMOVE_OK_HTML,
    _VACATION_LIST_HTML,
    _rejection,
    _ScriptedSession,
    _term_html,
)

NOVA = ("FCE0192", "1", "2026.4")
ATUAL = ("FGA0083", "1", "2026.4")
RESERVADA = ("FCE0405", "1", "2026.4")


async def test_aproveita_listagem_e_nao_repete_confirmacao():
    session = _ScriptedSession([_VACATION_LIST_HTML, _term_html(), _CONFIRM_OK_HTML])
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [], [("FCE0192", "01", "2026.4")], "senha", accept_terms=True
    )
    assert [n async for n in changes] == [1]
    assert (session.gets, len(session.posts)) == (1, 3)


@pytest.mark.parametrize(
    ("item", "reason"),
    [(RESERVADA, Reason.RESERVED_CLASSROOM), (ATUAL, Reason.ALREADY_REQUESTED)],
)
async def test_recusa_conhecida_nao_altera_a_grade(item, reason):
    session = _ScriptedSession([_VACATION_LIST_HTML])
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [ATUAL] if item == RESERVADA else [], [item], "senha", accept_terms=True
    )
    with pytest.raises(EnrollmentRejected) as exc:
        await anext(changes)
    assert exc.value.reason == reason
    assert (session.gets, len(session.posts)) == (1, 1)


async def test_troca_rele_viewstate_e_informa_retirada_antes_da_falha():
    session = _ScriptedSession(
        [
            _VACATION_LIST_HTML,
            _REMOVE_OK_HTML,
            _VACATION_LIST_HTML.replace("j_id2", "novo"),
            _rejection("Choque de horários"),
        ]
    )
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [ATUAL], [NOVA], "senha", accept_terms=True
    )
    assert await anext(changes) == 1
    with pytest.raises(EnrollmentRejected) as exc:
        await anext(changes)
    assert exc.value.reason == Reason.SCHEDULE_CONFLICT
    assert session.posts[-1][1]["javax.faces.ViewState"] == "novo"
    assert (session.gets, len(session.posts)) == (2, 4)


async def test_termos_recusados_nao_removem_turma():
    session = _ScriptedSession([])
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [ATUAL], [NOVA], "senha", accept_terms=False
    )
    with pytest.raises(EnrollmentRejected) as exc:
        await anext(changes)
    assert exc.value.reason == Reason.TERMS_NOT_ACCEPTED
    assert not session.posts


async def test_turma_ausente_nao_remove_a_anterior():
    session = _ScriptedSession([_VACATION_LIST_HTML])
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [ATUAL], [("FCE9999", "1", "2026.4")], "senha", accept_terms=True
    )
    with pytest.raises(EnrollmentClassroomNotFound):
        await anext(changes)
    assert len(session.posts) == 1


async def test_link_inconsistente_na_nova_turma_impede_retirada():
    html = _VACATION_LIST_HTML.replace("'id':'1631225'", "'id':'9999999'")
    session = _ScriptedSession([html])
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [ATUAL], [NOVA], "senha", accept_terms=True
    )
    with pytest.raises(SigaaParseError, match="sem o ID"):
        await anext(changes)
    assert (session.gets, len(session.posts)) == (1, 1)
