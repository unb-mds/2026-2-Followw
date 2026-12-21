from datetime import date
from unittest.mock import AsyncMock

import httpx
import pytest

from sigaa_client import (
    InstitutionalEvaluation,
    InstitutionalEvaluationAlreadyAnswered,
    InstitutionalEvaluationNotFound,
    SessionRenewed,
    SigaaClient,
    SigaaParseError,
)
from sigaa_client.config import DASHBOARD_PATH
from sigaa_client.private.institutional_evaluation import InstitutionalEvaluations

from .fakes import INTRO, JA_RESPONDIDA, LINHA, LISTAGEM, MENU


class SigaaLista:
    def __init__(self, opened: str) -> None:
        self.opened = opened
        self.requests: list[tuple[str, str]] = []
        self.menu_posts: list[dict[str, str]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append((request.method, request.url.path))
        match request.method, request.url.path:
            case "GET", path if path == DASHBOARD_PATH:
                return httpx.Response(200, text=MENU)
            case "POST", path if path == DASHBOARD_PATH:
                self.menu_posts.append(
                    dict(httpx.QueryParams(request.content.decode()))
                )
                return httpx.Response(200, text=LISTAGEM.format(rows=LINHA))
            case "POST", "/sigaa/avaliacao/calendario/lista.jsf":
                return httpx.Response(200, text=self.opened)
            case _:
                pytest.fail(f"Request inesperado para {request.url.path}")

    def client(self) -> SigaaClient:
        return SigaaClient(session_token="tok", transport=httpx.MockTransport(self))


def _avaliacao(*, answered: bool) -> InstitutionalEvaluation:
    return InstitutionalEvaluation(
        sigaa_id=123,
        semester="2026.2",
        title="AVALIAÇÃO DOCENTE PELO DISCENTE",
        respondent_profile="DISCENTE DE GRADUAÇÃO",
        distance_learning=False,
        response_starts_on=date(2026, 11, 19),
        response_ends_on=date(2027, 1, 31),
        answered=answered,
    )


async def test_lista_avaliacoes_pelo_menu_do_discente():
    sigaa = SigaaLista(INTRO)
    async with sigaa.client() as client:
        assert await client.institutional_evaluations.list_evaluations() == [
            _avaliacao(answered=False)
        ]
    assert sigaa.menu_posts[0] == {
        "menu:form_menu_discente": "menu:form_menu_discente",
        "id": "",
        "jscook_action": (
            "menu_form_menu_discente_discente_menu:A]"
            "#{ calendarioAvaliacaoInstitucionalBean.listar }"
        ),
        "javax.faces.ViewState": "VS1",
    }


async def test_avaliacao_que_o_sigaa_diz_ja_realizada_vem_como_respondida():
    sigaa = SigaaLista(JA_RESPONDIDA)
    async with sigaa.client() as client:
        assert await client.institutional_evaluations.list_evaluations() == [
            _avaliacao(answered=True)
        ]
    assert sigaa.requests[-1] == ("POST", "/sigaa/avaliacao/calendario/lista.jsf")


async def test_abrir_questionario_de_avaliacao_ja_respondida_gera_erro_proprio():
    sigaa = SigaaLista(JA_RESPONDIDA)
    async with sigaa.client() as client:
        with pytest.raises(InstitutionalEvaluationAlreadyAnswered):
            await client.institutional_evaluations.get_questionnaire(123)


@pytest.mark.parametrize(
    "motivo",
    [
        "Somente discentes de graduação ativos podem preencher a Avaliação Institucional.",
        "Não é possível realizar a avaliação porque você não está matriculado em alguma turma de graduação em 2027.1.",
    ],
)
async def test_oculta_avaliacao_recusada_e_informa_motivo_no_acesso_direto(motivo):
    sigaa = SigaaLista(f'<div id="painel-erros"><ul><li>{motivo}</li></ul></div>')
    async with sigaa.client() as client:
        assert await client.institutional_evaluations.list_evaluations() == []
        with pytest.raises(InstitutionalEvaluationNotFound) as error:
            await client.institutional_evaluations.get_questionnaire(123)
        assert str(error.value) == motivo


async def test_recusa_desconhecida_nao_oculta_avaliacao():
    sigaa = SigaaLista('<div id="painel-erros"><li>Erro interno.</li></div>')
    async with sigaa.client() as client:
        assert await client.institutional_evaluations.list_evaluations() == [
            _avaliacao(answered=False)
        ]
        with pytest.raises(SigaaParseError):
            await client.institutional_evaluations.get_questionnaire(123)


async def test_listagem_vazia_apos_renovacao_rele_o_viewstate():
    session = AsyncMock()
    session.get.side_effect = [
        httpx.Response(200, text=MENU),
        httpx.Response(200, text=MENU.replace("VS1", "VS2")),
    ]
    session.post.side_effect = [
        SessionRenewed(),
        httpx.Response(200, text=LISTAGEM.format(rows="")),
    ]

    assert await InstitutionalEvaluations(session).list_evaluations() == []
    assert session.get.await_count == 2
    assert [
        (call.kwargs["data"]["javax.faces.ViewState"], call.kwargs["allow_renewal"])
        for call in session.post.await_args_list
    ] == [("VS1", True), ("VS2", False)]


@pytest.mark.parametrize(
    "html",
    [
        "<h2>Portal Discente</h2>",
        LISTAGEM.format(rows="").replace("Perfil Entrevistado", "Outro"),
        LISTAGEM.format(rows=LINHA.replace("31/01/2027", "31/02/2027")),
    ],
)
async def test_listagem_com_layout_ou_dados_invalidos_gera_erro(html):
    session = AsyncMock()
    session.get.return_value = httpx.Response(200, text=MENU)
    session.post.return_value = httpx.Response(200, text=html)

    with pytest.raises(SigaaParseError, match="avaliaç"):
        await InstitutionalEvaluations(session).list_evaluations()
