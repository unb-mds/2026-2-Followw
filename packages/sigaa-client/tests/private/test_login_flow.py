import asyncio

import httpx
import pytest

from sigaa_client import SigaaClient, SigaaParseError
from sigaa_client.config import DASHBOARD_PATH, PORTAL_PATH

from ..fakes import CREDENTIALS, FakeSigaa, _cookie

_TELAS_POS_VINCULO = "/sigaa/telasPosSelecaoVinculos.jsf"


def _recording(sigaa: FakeSigaa, requests: list[httpx.Request]):
    """Como o balanceador: a 1ª visita ganha uma sessão solta, a 2ª a do nó."""

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == PORTAL_PATH and request.url.host == "sigaa.unb.br":
            sent = _cookie(request, "JSESSIONID")
            if sent in (None, "SOLTA.sigaa30"):
                pinned = "SOLTA.sigaa30" if sent is None else "app7~NO.sigaa07"
                return httpx.Response(
                    302,
                    headers={
                        "location": "https://sigaa.unb.br/sigaa/verTelaLogin.do",
                        "set-cookie": f"JSESSIONID={pinned}; Path=/",
                    },
                )
        return sigaa(request)

    return httpx.MockTransport(handle)


async def test_ticket_e_validado_com_o_cookie_que_fixa_o_no_do_sigaa():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()
    async with SigaaClient(CREDENTIALS, transport=_recording(sigaa, requests)) as c:
        token = await c.authenticate()

    validation = next(r for r in requests if r.url.path == "/sigaa/login/cas")
    assert _cookie(validation, "JSESSIONID") == "app7~NO.sigaa07"
    assert token == "app14~TOKEN1"


async def test_cookie_mais_especifico_do_painel_abre_a_sessao_em_outro_client():
    sigaa = FakeSigaa()
    pinned = _recording(sigaa, [])

    async def handle(request: httpx.Request) -> httpx.Response:
        response = await pinned.handle_async_request(request)
        if request.url.path == "/sigaa/login/cas":
            response.headers["set-cookie"] = "JSESSIONID=app14~TOKEN1; Path=/sigaa"
        return response

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        token = await c.authenticate()
    async with SigaaClient(session_token=token, transport=sigaa.transport) as outro:
        assert (await outro._session.get(DASHBOARD_PATH)).status_code == 200


async def test_login_para_antes_de_baixar_a_pagina_do_portal():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()
    async with SigaaClient(CREDENTIALS, transport=_recording(sigaa, requests)) as c:
        await c.authenticate()
        assert all(r.url.path != DASHBOARD_PATH for r in requests)

        page = await c._session.get(DASHBOARD_PATH)
    assert page.status_code == 200


async def test_login_percorre_telas_intermediarias_ate_o_portal():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = _TELAS_POS_VINCULO
            return response
        if request.url.path == _TELAS_POS_VINCULO:
            return httpx.Response(302, headers={"location": PORTAL_PATH})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"
    assert _TELAS_POS_VINCULO in [r.url.path for r in requests]


async def test_portal_que_manda_a_pagina_inicial_e_seguido_sem_loop():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()
    portal = 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal portal
        requests.append(request)
        path = request.url.path
        if path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/paginaInicial.do"
            return response
        if path == "/sigaa/paginaInicial.do":
            return httpx.Response(302, headers={"location": PORTAL_PATH})
        if path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            portal += 1
            # Só depois da página inicial o portal libera o painel.
            location = "/sigaa/paginaInicial.do" if portal == 1 else DASHBOARD_PATH
            return httpx.Response(302, headers={"location": location})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"
    paths = [r.url.path for r in requests]
    assert paths.count("/sigaa/paginaInicial.do") == 1
    assert paths[-1] == PORTAL_PATH


async def test_login_que_volta_a_tela_de_login_e_barulhento_mesmo_com_o_no_fixado():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()
    pinned = _recording(sigaa, requests)

    async def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/sigaa/login/cas":
            return httpx.Response(302, headers={"location": "/sigaa/verTelaLogin.do"})
        if request.url.path == "/sigaa/verTelaLogin.do":
            return httpx.Response(200, text="<html>Login</html>")
        return await pinned.handle_async_request(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(SigaaParseError, match="parou em .*verTelaLogin"):
            await c.authenticate()
        assert c.session_token is None


def _parando_em(sigaa: FakeSigaa, path: str, *, autentica: bool):
    """Valida o ticket sem emitir cookie novo, como o SIGAA."""
    pinned = _recording(sigaa, [])

    async def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/sigaa/login/cas":
            if autentica:
                sigaa.valid_tokens.add(_cookie(request, "JSESSIONID"))
            return httpx.Response(302, headers={"location": path})
        if request.url.path == path:
            return httpx.Response(200, text="<html>Tela</html>")
        return await pinned.handle_async_request(request)

    return httpx.MockTransport(handle)


@pytest.mark.parametrize("destino", ["/sigaa/telaAvisoLogon.jsf", DASHBOARD_PATH])
async def test_portal_confirma_a_sessao_do_no_fixado(destino):
    transport = _parando_em(FakeSigaa(), destino, autentica=True)
    async with SigaaClient(CREDENTIALS, transport=transport) as c:
        assert await c.authenticate() == "app7~NO.sigaa07"


async def test_aviso_de_logon_avanca_pelo_botao_continuar_ate_o_portal():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()
    aviso = """
    <form action="/sigaa/telaAvisoLogon.jsf" id="j_id_jsp_1" name="j_id_jsp_1" method="post">
      <input type="hidden" name="j_id_jsp_1" value="j_id_jsp_1"/>
      <input type="submit" name="j_id_jsp_1:continuar" value="Continuar &gt;&gt;"/>
      <input type="submit" name="j_id_jsp_1:nao_mostrar" value="Não visualizar mais essa mensagem"/>
      <input type="hidden" name="javax.faces.ViewState" value="j_id5"/>
    </form>
    """

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/telaAvisoLogon.jsf"
            return response
        if request.url.path == "/sigaa/telaAvisoLogon.jsf":
            if request.method == "GET":
                return httpx.Response(200, text=aviso)
            return httpx.Response(302, headers={"location": PORTAL_PATH})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"

    post = next(
        r
        for r in requests
        if r.url.path == "/sigaa/telaAvisoLogon.jsf" and r.method == "POST"
    )
    payload = dict(httpx.QueryParams(post.content.decode("iso-8859-1")))
    assert payload == {
        "j_id_jsp_1": "j_id_jsp_1",
        "j_id_jsp_1:continuar": "Continuar >>",
        "javax.faces.ViewState": "j_id5",
    }


@pytest.mark.parametrize("destino", ["/sigaa/manutencao.jsf", DASHBOARD_PATH])
async def test_redirecionamento_sem_sessao_aberta_e_barulhento(destino):
    transport = _parando_em(FakeSigaa(), destino, autentica=False)
    async with SigaaClient(CREDENTIALS, transport=transport) as c:
        with pytest.raises(SigaaParseError, match="parou em"):
            await c.authenticate()
        assert c.session_token is None


@pytest.mark.parametrize("fixou_no", [True, False])
async def test_cookie_novo_e_redirecionamento_direto_nao_comprovam_login(fixou_no):
    sigaa = FakeSigaa()
    transport = _recording(sigaa, []) if fixou_no else sigaa.transport

    async def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/sigaa/login/cas":
            return httpx.Response(
                302,
                headers={
                    "location": DASHBOARD_PATH,
                    "set-cookie": "JSESSIONID=anonimo; Path=/",
                },
            )
        return await transport.handle_async_request(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(SigaaParseError):
            await c.authenticate()
        assert c.session_token is None


@pytest.mark.parametrize("destino", [None, "/sigaa/aviso.jsf"])
async def test_portal_em_manutencao_ou_aviso_nao_confirma_a_sessao(destino):
    transport = _parando_em(FakeSigaa(), "/sigaa/aviso.jsf", autentica=False)

    async def handle(request: httpx.Request) -> httpx.Response:
        if (
            request.url.path == PORTAL_PATH
            and _cookie(request, "JSESSIONID") == "app7~NO.sigaa07"
        ):
            if destino:
                return httpx.Response(302, headers={"location": destino})
            return httpx.Response(200, text="Manutenção")
        return await transport.handle_async_request(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(SigaaParseError):
            await c.authenticate()
        assert c.session_token is None


async def test_login_continua_se_a_segunda_visita_ao_portal_travar(monkeypatch):
    monkeypatch.setattr("sigaa_client.private.session.PIN_NODE_TIMEOUT", 0.05)
    sigaa = FakeSigaa()
    visitas = 0

    async def handle(request: httpx.Request) -> httpx.Response:
        nonlocal visitas
        if request.url.path == PORTAL_PATH and not sigaa.logins:
            visitas += 1
            if visitas == 2:
                await asyncio.Event().wait()
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await asyncio.wait_for(c.authenticate(), timeout=1) == "app14~TOKEN1"
    assert visitas == 2


async def test_falha_no_cas_cancela_a_fixacao_do_no_em_andamento():
    iniciou = asyncio.Event()
    cancelada = asyncio.Event()
    erro = httpx.ConnectError("CAS fora do ar")

    async def handle(request: httpx.Request) -> httpx.Response:
        if request.url.host == "autenticacao.unb.br":
            await asyncio.wait_for(iniciou.wait(), timeout=2)
            raise erro
        iniciou.set()
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelada.set()
            raise
        raise AssertionError("inalcançável")

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(httpx.ConnectError) as falha:
            await c.authenticate()
    assert falha.value is erro
    assert cancelada.is_set()


async def test_login_nao_segue_redirecionamento_para_fora_da_unb():
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/sigaa/login/cas":
            return httpx.Response(
                302, headers={"location": "https://outro-dominio.com/sigaa"}
            )
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(SigaaParseError, match="não permitido"):
            await c.authenticate()


async def test_ticket_vai_direto_ao_sigaa_sem_o_301_do_endereco_antigo():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        response = sigaa(request)
        if request.method == "POST" and response.is_redirect:
            response.headers["location"] = (
                "https://sig.unb.br/sigaa/login/cas?ticket=ST-1"
            )
        return response

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"

    assert all(r.url.host != "sig.unb.br" for r in requests)
    validation = next(r for r in requests if r.url.path == "/sigaa/login/cas")
    assert validation.url.params["ticket"] == "ST-1"


async def test_login_pula_a_pagina_inicial_e_vai_ao_portal():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/paginaInicial.do"
            return response
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"

    paths = [r.url.path for r in requests]
    assert len(paths) == 6
    assert paths[-2:] == ["/sigaa/login/cas", PORTAL_PATH]


async def test_pagina_inicial_com_jsessionid_no_path_tambem_e_pulada():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/paginaInicial.do;jsessionid=X"
            return response
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        await c.authenticate()

    assert all("paginaInicial" not in r.url.path for r in requests)


async def test_login_para_no_painel_mesmo_pelo_endereco_antigo_do_sigaa():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = f"https://sig.unb.br{DASHBOARD_PATH}"
            return response
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"
    assert all(r.url.path != DASHBOARD_PATH for r in requests)


async def test_pagina_inicial_no_endereco_antigo_aproveita_os_dois_atalhos():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "https://sig.unb.br/sigaa/paginaInicial.do"
            return response
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"

    assert all(r.url.host != "sig.unb.br" for r in requests)
    assert all(r.url.path != "/sigaa/paginaInicial.do" for r in requests)
    assert requests[-1].url.path == PORTAL_PATH


async def test_pagina_inicial_com_parametros_nao_e_pulada():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/paginaInicial.do?destino=avisos"
            return response
        if request.url.path == "/sigaa/paginaInicial.do":
            return httpx.Response(302, headers={"location": PORTAL_PATH})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        await c.authenticate()
    landing = next(r for r in requests if r.url.path == "/sigaa/paginaInicial.do")
    assert landing.url.params["destino"] == "avisos"
