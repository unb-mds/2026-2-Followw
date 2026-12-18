from io import BytesIO

import httpx
import pytest
from PIL import Image

from sigaa_client import (
    Professor,
    SigaaClient,
    SigaaParseError,
    SigaaPublicClient,
    Unit,
)
from sigaa_client.config import (
    CLASSROOMS_PATH,
    DASHBOARD_PATH,
    PUBLIC_HOME_PATH,
    PUBLIC_PROFESSOR_DISCIPLINES_PATH,
    PUBLIC_PROFESSOR_PROFILE_PATH,
    SIGAA_BASE_URL,
)
from sigaa_client.private.classrooms import Classrooms
from sigaa_client.private.documents import Documents
from sigaa_client.utils.parse_context import capture_parse_error

from .fakes import CREDENTIALS, HISTORY, FakeSigaa


def _response(method: str, path: str, text: str, status: int = 200) -> httpx.Response:
    return httpx.Response(
        status,
        text=text,
        request=httpx.Request(method, f"{SIGAA_BASE_URL}{path}"),
    )


async def test_erro_de_parse_no_perfil_anexa_html_e_metadados_http():
    broken_dashboard = "<html><body><div>portal sem bloco de perfil</div></body></html>"
    fake = FakeSigaa()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == DASHBOARD_PATH:
            return httpx.Response(200, text=broken_dashboard)
        return fake(request)

    async with SigaaClient(
        credentials=CREDENTIALS, transport=httpx.MockTransport(handler)
    ) as client:
        with pytest.raises(SigaaParseError) as exc_info:
            await client.profile.get_profile()

    error = exc_info.value
    assert error.html == broken_dashboard
    assert error.method == "GET"
    assert error.url == f"{SIGAA_BASE_URL}{DASHBOARD_PATH}"
    assert error.status_code == 200


async def test_erro_de_parse_no_login_anexa_html_da_tela_do_cas():
    broken_cas = "<html><body><p>manutenção do CAS</p></body></html>"
    fake = FakeSigaa(form=broken_cas)

    async with SigaaClient(credentials=CREDENTIALS, transport=fake.transport) as client:
        with pytest.raises(SigaaParseError) as exc_info:
            await client.authenticate()

    error = exc_info.value
    assert error.html == broken_cas
    assert error.method == "GET"
    assert error.url is not None and "autenticacao.unb.br" in error.url
    assert error.status_code == 200


async def test_erro_de_parse_na_listagem_paralela_anexa_a_pagina_exata_que_falhou():
    broken_history = "<html><body><p>sem tabela de turmas</p></body></html>"
    valid_dashboard = "<html><body><div id='turmas-portal'></div></body></html>"

    class _Session:
        async def get(self, url: str, **_: object) -> httpx.Response:
            body = broken_history if url == CLASSROOMS_PATH else valid_dashboard
            return _response("GET", url, body)

    with pytest.raises(SigaaParseError) as exc_info:
        await Classrooms(_Session()).list_classrooms()  # type: ignore[arg-type]

    error = exc_info.value
    assert error.html == broken_history
    assert error.method == "GET"
    assert error.url == f"{SIGAA_BASE_URL}{CLASSROOMS_PATH}"
    assert error.status_code == 200


async def test_erro_de_parse_em_scraper_publico_com_multiplas_paginas_anexa_a_pagina_correta():
    broken_profile = "<html><body><p>perfil docente quebrado</p></body></html>"
    valid_disciplines = "<html><body><div id='disciplinas-graduacao'><table></table></div></body></html>"
    professor = Professor(
        siape="1234567",
        name="Fulano da Silva",
        unit=Unit(id=1, name="DEPTO"),
        url=f"{SIGAA_BASE_URL}{PUBLIC_PROFESSOR_PROFILE_PATH}?siape=1234567",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == PUBLIC_HOME_PATH:
            return httpx.Response(200, text="<html>home</html>")
        if request.url.path == PUBLIC_PROFESSOR_PROFILE_PATH:
            return httpx.Response(200, text=broken_profile)
        if request.url.path == PUBLIC_PROFESSOR_DISCIPLINES_PATH:
            return httpx.Response(200, text=valid_disciplines)
        raise AssertionError(f"URL inesperada: {request.url}")

    async with SigaaPublicClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(SigaaParseError) as exc_info:
            await client.professors.get_profile(professor)

    error = exc_info.value
    assert error.html == broken_profile
    assert error.method == "GET"
    assert error.url == f"{SIGAA_BASE_URL}{PUBLIC_PROFESSOR_PROFILE_PATH}?siape=1234567"
    assert error.status_code == 200


async def test_erro_de_parse_em_estatisticas_de_imagem_nao_anexa_bytes_no_html():
    entry = """
    <html><body>
      <script>var nomeTurma = "Turma: FGA0146 - ESTRUTURAS DE DADOS 1 (2026.2 - T01)";</script>
      <form id="formMenu" action="/sigaa/ava/index.jsf">
        <input type="hidden" name="javax.faces.ViewState" value="j1" />
        <a onclick="jsfcljs(x,{'menu':'stat'},'');">Situação dos Discentes</a>
      </form>
    </body></html>
    """
    stats_page = """
    <html><body>
      <script>var nomeTurma = "Turma: FGA0146 - ESTRUTURAS DE DADOS 1 (2026.2 - T01)";</script>
      <div id="conteudo">
        <img src="/sigaa/servlet/DisplayChart?filename=jfreechart-1.png" />
      </div>
    </body></html>
    """
    history = HISTORY.replace(
        "<body>",
        '<body><form name="form" action="/sigaa/entrar.jsf">'
        '<input type="hidden" name="javax.faces.ViewState" value="j1"/>',
    ).replace("</body>", "</form></body>")

    class _Session:
        def __init__(self) -> None:
            self.posts = 0

        async def get(self, url: str, **_: object) -> httpx.Response:
            if url == CLASSROOMS_PATH:
                return _response("GET", url, history)
            buffer = BytesIO()
            Image.new("RGB", (10, 10), "white").save(buffer, format="PNG")
            return httpx.Response(
                200,
                content=buffer.getvalue(),
                request=httpx.Request("GET", f"{SIGAA_BASE_URL}{url}"),
            )

        async def post(self, url: str, **_: object) -> httpx.Response:
            self.posts += 1
            body = entry if self.posts == 1 else stats_page
            return httpx.Response(200, text=body, request=httpx.Request("POST", url))

    with pytest.raises(SigaaParseError) as exc_info:
        await Classrooms(_Session()).get_classroom_statistics("AAA")  # type: ignore[arg-type]

    error = exc_info.value
    assert error.html is None
    assert error.method == "GET"
    assert (
        error.url
        == f"{SIGAA_BASE_URL}/sigaa/servlet/DisplayChart?filename=jfreechart-1.png"
    )
    assert error.status_code == 200


async def test_erro_de_parse_quando_sigaa_devolve_html_em_vez_de_pdf_anexa_html():
    dashboard = """
    <html><body>
      <form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf">
        <input type="hidden" name="javax.faces.ViewState" value="j1" />
      </form>
    </body></html>
    """
    unexpected_html = "<html><body><h1>Sessão ou página inesperada</h1></body></html>"

    class _Session:
        async def get(self, url: str, **_: object) -> httpx.Response:
            return _response("GET", url, dashboard)

        async def post(self, url: str, **_: object) -> httpx.Response:
            return httpx.Response(
                200, text=unexpected_html, request=httpx.Request("POST", url)
            )

    with pytest.raises(SigaaParseError) as exc_info:
        await Documents(_Session()).get_transcript_pdf()  # type: ignore[arg-type]

    error = exc_info.value
    assert error.html == unexpected_html
    assert error.method == "POST"
    assert error.url == f"{SIGAA_BASE_URL}/sigaa/portais/discente/discente.jsf"
    assert error.status_code == 200


def test_contexto_interno_nao_e_sobrescrito_por_captura_externa():
    inner = _response("GET", "/sigaa/interna.jsf", "<html>interna</html>")
    outer = _response("GET", "/sigaa/externa.jsf", "<html>externa</html>")

    with (
        pytest.raises(SigaaParseError) as exc_info,
        capture_parse_error(outer),
        capture_parse_error(inner),
    ):
        raise SigaaParseError("falhou na interna")

    error = exc_info.value
    assert error.html == "<html>interna</html>"
    assert error.url == f"{SIGAA_BASE_URL}/sigaa/interna.jsf"


def test_erro_sem_contexto_mantem_atributos_como_none():
    error = SigaaParseError("PDF inválido")
    assert error.html is None
    assert error.method is None
    assert error.url is None
    assert error.status_code is None
