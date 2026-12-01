from datetime import date
from unittest.mock import AsyncMock

import httpx
import pytest

from sigaa_client import (
    InstitutionalEvaluation,
    InstitutionalEvaluationNotFound,
    SessionRenewed,
    SigaaClient,
    SigaaParseError,
)
from sigaa_client.config import DASHBOARD_PATH
from sigaa_client.private.institutional_evaluation import InstitutionalEvaluations

from .fakes import (
    LINHA,
    LINHA_ABERTA,
    LINHA_ANTERIOR,
    LISTAGEM,
    LISTAGEM_ANTERIOR,
    MENU,
    QUESTIONARIO_ANTERIOR,
)

_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]"
    "#{ avaliacaoInstitucionalAnterior.listaAnterior }"
)
_ROWS = LINHA_ABERTA + LINHA_ANTERIOR


async def test_lista_anteriores_pelo_menu_e_ignora_avaliacao_sem_link_de_rever():
    def handle(request):
        assert request.url.path == DASHBOARD_PATH
        if request.method == "GET":
            return httpx.Response(200, text=MENU)
        payload = dict(httpx.QueryParams(request.content.decode()))
        assert payload["jscook_action"] == _MENU_ACTION
        return httpx.Response(200, text=LISTAGEM_ANTERIOR.format(rows=_ROWS))

    async with SigaaClient(
        session_token="tok", transport=httpx.MockTransport(handle)
    ) as client:
        assert await client.institutional_evaluations.list_previous_evaluations() == [
            InstitutionalEvaluation(
                sigaa_id=7031,
                semester="2026.1",
                title="AVALIAÇÃO DOCENTE PELO DISCENTE",
                respondent_profile=None,
                distance_learning=False,
                response_starts_on=date(2026, 6, 30),
                response_ends_on=date(2026, 8, 6),
                answered=True,
            )
        ]


@pytest.mark.parametrize(
    "html",
    [
        "<h2>Portal Discente</h2>",
        LISTAGEM.format(rows=LINHA),
        LISTAGEM_ANTERIOR.format(rows=_ROWS).replace("Formulário", "Outro"),
        LISTAGEM_ANTERIOR.format(
            rows=LINHA_ANTERIOR.replace("06/08/2026", "31/02/2026")
        ),
        LISTAGEM_ANTERIOR.format(rows=LINHA_ANTERIOR.replace("'id':'7031'", "")),
    ],
)
async def test_lista_anteriores_com_layout_ou_dados_invalidos_gera_erro(html):
    session = AsyncMock()
    session.get.return_value = httpx.Response(200, text=MENU)
    session.post.return_value = httpx.Response(200, text=html)

    with pytest.raises(SigaaParseError, match="avaliaç"):
        await InstitutionalEvaluations(session).list_previous_evaluations()


async def test_visualiza_avaliacao_anterior_seguindo_o_link_de_rever():
    requests = []

    def handle(request):
        requests.append((request.method, request.url.path))
        if request.method == "GET":
            return httpx.Response(200, text=MENU)
        payload = dict(httpx.QueryParams(request.content.decode()))
        if request.url.path == "/sigaa/avaliacao/calendario/lista_anterior.jsf":
            assert payload == {
                "j_id_1": "j_id_1",
                "j_id_1:reverj_id_1": "j_id_1:reverj_id_1",
                "id": "7031",
                "javax.faces.ViewState": "VS-anterior",
            }
            return httpx.Response(200, text=QUESTIONARIO_ANTERIOR)
        return httpx.Response(200, text=LISTAGEM_ANTERIOR.format(rows=_ROWS))

    async with SigaaClient(
        session_token="tok", transport=httpx.MockTransport(handle)
    ) as client:
        questionnaire = (
            await client.institutional_evaluations.get_previous_questionnaire(7031)
        )

    assert requests == [
        ("GET", DASHBOARD_PATH),
        ("POST", DASHBOARD_PATH),
        ("POST", "/sigaa/avaliacao/calendario/lista_anterior.jsf"),
    ]
    assert questionnaire.evaluation.semester == "2026.1"
    assert questionnaire.evaluation.respondent_profile is None
    assert [target.instructor for target in questionnaire.targets] == [
        "Ana",
        "Bia",
        "Carlos",
    ]
    assert questionnaire.targets[0].questions[0].answer == "10"
    assert questionnaire.comments[0].text == "Texto de rascunho"


@pytest.mark.parametrize("sigaa_id", [123, 7032])
async def test_avaliacao_fora_da_lista_de_anteriores_nao_abre_questionario(sigaa_id):
    session = AsyncMock()
    session.get.return_value = httpx.Response(200, text=MENU)
    session.post.return_value = httpx.Response(
        200, text=LISTAGEM_ANTERIOR.format(rows=_ROWS)
    )

    with pytest.raises(InstitutionalEvaluationNotFound):
        await InstitutionalEvaluations(session).get_previous_questionnaire(sigaa_id)

    assert session.post.await_count == 1


async def test_avaliacao_anterior_reabre_desde_o_portal_apos_renovacao():
    session = AsyncMock()
    session.get.side_effect = [
        httpx.Response(200, text=MENU),
        httpx.Response(200, text=MENU.replace("VS1", "VS2")),
    ]
    listing = LISTAGEM_ANTERIOR.format(rows=_ROWS)
    session.post.side_effect = [
        httpx.Response(200, text=listing),
        SessionRenewed(),
        httpx.Response(200, text=listing.replace("VS-anterior", "VS-anterior-2")),
        httpx.Response(200, text=QUESTIONARIO_ANTERIOR),
    ]

    questionnaire = await InstitutionalEvaluations(session).get_previous_questionnaire(
        7031
    )

    assert questionnaire.targets
    assert [
        (call.kwargs["data"]["javax.faces.ViewState"], call.kwargs["allow_renewal"])
        for call in session.post.await_args_list
    ] == [
        ("VS1", True),
        ("VS-anterior", True),
        ("VS2", False),
        ("VS-anterior-2", False),
    ]
