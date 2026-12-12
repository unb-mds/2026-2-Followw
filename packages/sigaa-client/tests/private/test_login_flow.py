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
        if request.url.path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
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
    """Valida o ticket sem emitir cookie novo, como o SIGAA, e para numa tela 200."""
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


async def test_login_que_para_em_aviso_mantem_a_sessao_do_no_fixado():
    transport = _parando_em(FakeSigaa(), "/sigaa/telaAvisoLogon.jsf", autentica=True)
    async with SigaaClient(CREDENTIALS, transport=transport) as c:
        assert await c.authenticate() == "app7~NO.sigaa07"


async def test_tela_fora_do_login_sem_sessao_aberta_e_barulhenta():
    transport = _parando_em(FakeSigaa(), "/sigaa/manutencao.jsf", autentica=False)
    async with SigaaClient(CREDENTIALS, transport=transport) as c:
        with pytest.raises(SigaaParseError, match="parou em .*manutencao"):
            await c.authenticate()
        assert c.session_token is None


async def test_falha_no_cas_cancela_a_fixacao_do_no_em_andamento():
    cancelada = asyncio.Event()

    async def handle(request: httpx.Request) -> httpx.Response:
        if request.url.host == "autenticacao.unb.br":
            raise httpx.ConnectError("CAS fora do ar", request=request)
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelada.set()
            raise
        raise AssertionError("inalcançável")

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(httpx.ConnectError):
            await c.authenticate()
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
        if request.url.path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        assert await c.authenticate() == "app14~TOKEN1"

    paths = [r.url.path for r in requests]
    assert "/sigaa/paginaInicial.do" not in paths
    assert paths[-1] == PORTAL_PATH


async def test_pagina_inicial_com_jsessionid_no_path_tambem_e_pulada():
    requests: list[httpx.Request] = []
    sigaa = FakeSigaa()

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/sigaa/login/cas":
            response = sigaa(request)
            response.headers["location"] = "/sigaa/paginaInicial.do;jsessionid=X"
            return response
        if request.url.path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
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
        if request.url.path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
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
        if request.url.path == PORTAL_PATH and _cookie(request, "JSESSIONID"):
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
        return sigaa(request)

    async with SigaaClient(CREDENTIALS, transport=httpx.MockTransport(handle)) as c:
        await c.authenticate()
    landing = next(r for r in requests if r.url.path == "/sigaa/paginaInicial.do")
    assert landing.url.params["destino"] == "avisos"
