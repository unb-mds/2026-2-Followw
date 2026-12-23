import pytest

from sigaa_client import SigaaParseError
from sigaa_client.private.vacation_enrollments import VacationEnrollments

from .helpers import (
    _CONFIRM_OK_HTML,
    _REMOVE_OK_HTML,
    _VACATION_LIST_HTML,
    _portal,
    _ScriptedSession,
    _term_html,
)

REMOVED = "Solicitação de Matrícula removido(a) com sucesso."
_REMOVED_LIST_HTML = _VACATION_LIST_HTML.replace(" (Matrícula solicitada)", "").replace(
    'alt="Remover Matrícula"', ""
)


async def test_retirada_que_cai_no_portal_e_refeita_numa_sessao_nova() -> None:
    session = _ScriptedSession(
        [_VACATION_LIST_HTML, _portal(), _VACATION_LIST_HTML, _REMOVE_OK_HTML]
    )
    message = await VacationEnrollments(session).remove_vacation_enrollment(1631635)

    assert message == REMOVED
    assert session.renewals == 1
    assert [data.get("id") for _, data in session.posts] == [
        None,
        "1631635",
        None,
        "1631635",
    ]


async def test_retirada_ja_feita_nao_e_reenviada() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _portal(), _REMOVED_LIST_HTML])
    message = await VacationEnrollments(session).remove_vacation_enrollment(1631635)

    assert message == REMOVED
    assert len(session.posts) == 3


async def test_retirada_ignorada_duas_vezes_levanta_erro() -> None:
    session = _ScriptedSession(
        [_VACATION_LIST_HTML, _portal(), _VACATION_LIST_HTML, _portal()]
    )
    with pytest.raises(SigaaParseError, match="não confirmou a remoção"):
        await VacationEnrollments(session).remove_vacation_enrollment(1631635)
    assert session.renewals == 1


async def test_lote_continua_depois_de_refazer_a_retirada() -> None:
    session = _ScriptedSession(
        [
            _VACATION_LIST_HTML,
            _portal(),
            _VACATION_LIST_HTML,
            _REMOVE_OK_HTML,
            _VACATION_LIST_HTML,
            _term_html(),
            _CONFIRM_OK_HTML,
        ]
    )
    changes = VacationEnrollments(session).change_vacation_enrollment(
        [("FGA0083", "01", "2026.4")],
        [("FCE0192", "01", "2026.4")],
        "segredo",
        accept_terms=True,
    )
    assert [count async for count in changes] == [1, 2]
    assert session.renewals == 1


async def test_solicitacao_que_cai_no_portal_nao_e_repetida() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _portal()])
    with pytest.raises(SigaaParseError):
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert session.renewals == 0
    assert len(session.posts) == 2
