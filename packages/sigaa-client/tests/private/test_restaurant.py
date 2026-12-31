from datetime import date
from decimal import Decimal
from pathlib import Path

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import Credentials, SigaaClient
from sigaa_client.config import DASHBOARD_PATH
from sigaa_client.exceptions import (
    RestaurantStatementProcessing,
    RestaurantStatementUnavailable,
    SigaaParseError,
)
from sigaa_client.private.documents import _STUDENT_CARD_MENU_ACTION
from sigaa_client.private.restaurant import (
    _credentials,
    _month_number,
    _parse_amount,
    _statement,
)

CARTEIRINHA_PDF = (
    Path(__file__).resolve().parents[1] / "fixtures" / "carteirinha.pdf"
).read_bytes()

FORM_EXTRATO = """
<form id="formExibirExtrato" name="formExibirExtrato" method="post"
      action="/sigaa/portais/discente/discente.jsf">
  <input type="hidden" name="formExibirExtrato" value="formExibirExtrato" />
  <a href="#" onclick="jsfcljs(document.getElementById('formExibirExtrato'),
    {'formExibirExtrato:botao':'formExibirExtrato:botao'},'');return false;"
  >Mostrar Extrato do Restaurante</a>
</form>
<input type="hidden" name="javax.faces.ViewState" value="VS1" />
"""

FORM_MENU_DISCENTE = """
<form id="menu:form_menu_discente" name="menu:form_menu_discente" method="post"
      action="/sigaa/portais/discente/discente.jsf">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente" />
  <input type="hidden" name="id" value="494110" />
  <input type="hidden" name="jscook_action" />
  <input type="hidden" name="javax.faces.ViewState" value="VS1" />
</form>
"""

EXTRATO_TABLE = """
<h4>Extrato no Restaurante Universitário</h4>
<table>
  <tr><td>20/09/2026 12:23</td><td>Saldo</td><td>R$ 0,00</td></tr>
  <tr><td>17/09/2026 12:00</td><td>Grupo 1 Almoço</td><td>R$ 8,50</td></tr>
</table>
"""

DASHBOARD = f"<html><body>{FORM_EXTRATO}{FORM_MENU_DISCENTE}</body></html>"

DASHBOARD_SEM_NADA = "<html><body></body></html>"

DASHBOARD_COM_EXTRATO = f"<html><body>{EXTRATO_TABLE}</body></html>"


class FakeDashboard:
    """Simula o postback: só devolve o extrato/PDF pra quem manda o form certo."""

    def __init__(self, initial: str = DASHBOARD, *, keep_link: bool = False) -> None:
        self.initial = initial
        self.expanded = False
        self.keep_link = keep_link
        self.statement = EXTRATO_TABLE
        self.requests: list[httpx.Request] = []

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.method == "GET":
            if self.expanded:
                return httpx.Response(
                    200, text=self.statement + (FORM_EXTRATO if self.keep_link else "")
                )
            return httpx.Response(200, text=self.initial)

        payload = dict(httpx.QueryParams(request.content.decode()))
        if payload.get("formExibirExtrato") == "formExibirExtrato":
            assert payload["javax.faces.ViewState"] == "VS1"
            self.expanded = not self.expanded
            return httpx.Response(
                200, text=self.statement if self.expanded else self.initial
            )
        if payload.get("jscook_action") == _STUDENT_CARD_MENU_ACTION:
            return httpx.Response(
                200,
                content=CARTEIRINHA_PDF,
                headers={"content-type": "application/pdf"},
            )
        return httpx.Response(200, text=self.initial)


async def test_get_restaurant_statement_faz_get_e_postback():
    sigaa = FakeDashboard()
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        statement = await client.restaurant.get_restaurant_statement()

    assert [r.method for r in sigaa.requests] == ["GET", "POST"]
    assert statement.balance == Decimal("0.00")
    assert statement.group == 1
    assert statement.entries[0].description == "Saldo"
    assert statement.entries[1].amount == Decimal("8.50")


async def test_extrato_refaz_o_postback_quando_a_sessao_cai_no_meio():
    sigaa = FakeDashboard()
    form = (
        '<form action="/sso-server/login"><input type="text" name="u" />'
        '<input type="password" name="p" /></form>'
    )

    def handle(request: httpx.Request) -> httpx.Response:
        cookie = request.headers.get("cookie", "")
        match request.url.host, request.url.path:
            case "autenticacao.unb.br", _:
                if request.method == "GET":
                    return httpx.Response(200, text=form)
                return httpx.Response(
                    302, headers={"location": "https://sigaa.unb.br/sigaa/login/cas"}
                )
            case _, "/sigaa/login/cas":
                return httpx.Response(
                    302,
                    headers={
                        "location": "/sigaa/portais/discente/discente.jsf",
                        "set-cookie": "JSESSIONID=novo; Path=/",
                    },
                )
            case _, "/sigaa/verTelaLogin.do":
                return httpx.Response(200, text=form)
            case _, "/sigaa/verPortalDiscente.do" if "JSESSIONID=novo" in cookie:
                return httpx.Response(302, headers={"location": DASHBOARD_PATH})
        # A sessão antiga ainda abre o portal, mas morre antes do postback.
        if request.method == "POST" and "velho" in cookie:
            return httpx.Response(
                302, headers={"location": "https://sigaa.unb.br/sigaa/verTelaLogin.do"}
            )
        return sigaa(request)

    credentials = Credentials(registration="251000000", password="senha")
    async with SigaaClient(
        credentials, session_token="velho", transport=httpx.MockTransport(handle)
    ) as client:
        statement = await client.restaurant.get_restaurant_statement()

    assert statement.balance == Decimal("0.00")


async def test_extrato_com_debito_antes_do_simbolo_da_moeda():
    sigaa = FakeDashboard()
    sigaa.statement = EXTRATO_TABLE.replace("R$ 8,50", "-R$ 4,50")
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        statement = await client.restaurant.get_restaurant_statement()

    assert statement.balance == Decimal("0.00")
    assert statement.group == 1
    assert statement.entries[1].amount == Decimal("-4.50")


async def test_extrato_sem_link_e_erro_e_nao_faz_postback():
    sigaa = FakeDashboard(initial=DASHBOARD_SEM_NADA)
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        with pytest.raises(SigaaParseError, match="ausente no portal"):
            await client.restaurant.get_restaurant_statement()

    assert [r.method for r in sigaa.requests] == ["GET"]


@pytest.mark.parametrize("keep_link", [False, True])
@pytest.mark.parametrize("new_client", [False, True])
async def test_extrato_repetido_le_tabela_aberta_sem_fechar_ou_reusar_saldo(
    keep_link, new_client
):
    sigaa = FakeDashboard(keep_link=keep_link)
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        first = await client.restaurant.get_restaurant_statement()
        assert first.balance == Decimal("0.00")
        for amount in ("49,50", "51,00", "40,00"):
            sigaa.statement = EXTRATO_TABLE.replace("0,00", amount)
            if new_client:
                async with SigaaClient(
                    session_token="tok", transport=sigaa.transport
                ) as other:
                    statement = await other.restaurant.get_restaurant_statement()
            else:
                statement = await client.restaurant.get_restaurant_statement()
            assert statement.balance == Decimal(amount.replace(",", "."))
            assert len(statement.entries) == 2
    assert [r.method for r in sigaa.requests] == ["GET", "POST", "GET", "GET", "GET"]


async def test_postback_sem_extrato_nao_vira_saldo_vazio():
    sigaa = FakeDashboard()
    sigaa.statement = DASHBOARD_SEM_NADA
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        with pytest.raises(SigaaParseError, match="após o postback"):
            await client.restaurant.get_restaurant_statement()


EXTRATO_INDISPONIVEL = (
    "<html><body><p>Extrato do restaurante indispon&#237;vel</p></body></html>"
)
EXTRATO_PROCESSAMENTO = (
    '<html><body><div id="painel-erros"><ul class="erros">'
    "<li>Extrato indispon&#237;vel durante processamento de matr&#237;cula</li>"
    "</ul></div></body></html>"
)


@pytest.mark.parametrize(
    "pagina,erro",
    [
        (EXTRATO_INDISPONIVEL, RestaurantStatementUnavailable),
        (EXTRATO_PROCESSAMENTO, RestaurantStatementProcessing),
    ],
)
async def test_aviso_de_extrato_indisponivel_apos_o_postback(pagina, erro):
    sigaa = FakeDashboard()
    sigaa.statement = pagina
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        with pytest.raises(erro, match="indisponível") as exc_info:
            await client.restaurant.get_restaurant_statement()
        assert type(exc_info.value) is erro


async def test_aviso_de_extrato_indisponivel_no_portal_nao_faz_postback():
    sigaa = FakeDashboard(initial=EXTRATO_INDISPONIVEL)
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        with pytest.raises(RestaurantStatementUnavailable) as exc_info:
            await client.restaurant.get_restaurant_statement()
        assert type(exc_info.value) is RestaurantStatementUnavailable

    assert [r.method for r in sigaa.requests] == ["GET"]


def test_extrato_com_titulo_sem_tabela_e_barulhento():
    with pytest.raises(SigaaParseError, match="Tabela do extrato"):
        _statement(
            BeautifulSoup("<h4>Extrato no Restaurante Universitário</h4>", "lxml")
        )


@pytest.mark.parametrize("group", [1, 2, 3, 4])
def test_extrato_infere_grupo_e_saldo_mais_recentes_sem_somar_movimentos(group):
    page = BeautifulSoup(
        f"""
        <h4>Extrato no Restaurante Universitário</h4><table>
        <tr><td>20/09/2026 12:00</td><td>Grupo 2 Almoço</td><td>6,10</td></tr>
        <tr><td>24/09/2026 12:00</td><td>GRUPO {group} Jantar</td><td>6,10</td></tr>
        <tr><td>25/09/2026 12:00</td><td>Saldo atual:</td><td>-1,50</td></tr>
        <tr><td>20/09/2026 12:00</td><td>Saldo</td><td>100,00</td></tr>
        </table>
    """,
        "lxml",
    )
    statement = _statement(page)
    assert statement.group == group
    assert statement.balance == Decimal("-1.50")
    assert [entry.amount for entry in statement.entries] == [
        Decimal("6.10"),
        Decimal("6.10"),
        Decimal("-1.50"),
        Decimal("100.00"),
    ]


def test_extrato_sem_movimentos_de_grupo_mantem_saldo():
    page = BeautifulSoup(
        """
        <h4>Extrato no Restaurante Universitário</h4><table>
        <tr><td>25/09/2026 22:15</td><td>Saldo</td><td>49,50</td></tr>
        <tr><td>18/09/2026 22:15</td><td>Saldo Anterior</td><td>49,50</td></tr>
        </table>
    """,
        "lxml",
    )
    statement = _statement(page)
    assert statement.balance == Decimal("49.50")
    assert statement.group is None
    assert len(statement.entries) == 2


def test_extrato_sem_saldo_e_erro():
    page = BeautifulSoup(
        """
        <h4>Extrato no Restaurante Universitário</h4><table>
        <tr><td>25/09/2026 12:00</td><td>Compra de créditos</td><td>20,00</td></tr>
        </table>
    """,
        "lxml",
    )
    with pytest.raises(SigaaParseError, match="Saldo do RU ausente"):
        _statement(page)


async def test_get_restaurant_credentials_le_token_e_validade():
    sigaa = FakeDashboard()
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        credentials = await client.restaurant.get_restaurant_credentials()

    assert [r.method for r in sigaa.requests] == ["GET", "POST"]
    assert credentials.token == "TESTE0000000001"
    assert credentials.valid_until == date(2027, 3, 1)


@pytest.mark.parametrize("content", [b"<html>Erro do SIGAA</html>", b""])
async def test_carteirinha_rejeita_resposta_sem_pdf(content):
    sigaa = FakeDashboard()

    def handle(request):
        if request.method == "POST":
            return httpx.Response(200, content=content)
        return sigaa(request)

    async with SigaaClient(
        session_token="tok", transport=httpx.MockTransport(handle)
    ) as client:
        with pytest.raises(SigaaParseError, match="PDF da carteirinha"):
            await client.restaurant.get_restaurant_credentials()


async def test_get_restaurant_credentials_sem_menu_e_barulhento():
    sigaa = FakeDashboard(initial=DASHBOARD_SEM_NADA)
    async with SigaaClient(session_token="tok", transport=sigaa.transport) as client:
        with pytest.raises(SigaaParseError):
            await client.restaurant.get_restaurant_credentials()

    assert [r.method for r in sigaa.requests] == ["GET"]


def test_statement_ausente_devolve_none():
    assert _statement(BeautifulSoup(DASHBOARD, "lxml")) is None


def test_statement_parseia_data_descricao_e_valor():
    entries = _statement(BeautifulSoup(DASHBOARD_COM_EXTRATO, "lxml")).entries

    assert entries[0].description == "Saldo"
    assert entries[0].amount == Decimal("0.00")
    assert entries[1].description == "Grupo 1 Almoço"
    assert entries[1].amount == Decimal("8.50")


@pytest.mark.parametrize(
    "value,expected",
    [
        ("R$ 1.234,56", "1234.56"),
        ("-R$ 4,50", "-4.50"),
        ("-R$ 1.234,56", "-1234.56"),
        ("R$ -4,50", "-4.50"),
        ("-4,50", "-4.50"),
        ("+R$ 4,50", "4.50"),
        ("-R$\u00a04,50", "-4.50"),
        ("R$ 0,00", "0.00"),
    ],
)
def test_parse_amount_le_formato_brasileiro(value, expected):
    assert _parse_amount(value) == Decimal(expected)


def test_parse_amount_invalido_e_barulhento():
    with pytest.raises(SigaaParseError):
        _parse_amount("grátis")


def test_credentials_le_token_e_validade_do_pdf():
    credentials = _credentials(CARTEIRINHA_PDF)

    assert credentials.token == "TESTE0000000001"
    assert credentials.valid_until == date(2027, 3, 1)


def test_month_number_ignora_acento_e_caixa():
    assert _month_number("MARÇO") == 3


def test_month_number_invalido_e_barulhento():
    with pytest.raises(SigaaParseError):
        _month_number("Blursday")
