import asyncio
import inspect
from collections.abc import AsyncIterator, Awaitable, Callable, Collection, Mapping
from contextlib import asynccontextmanager, suppress
from typing import Any
from urllib.parse import urlencode, urljoin

import httpx
from bs4 import BeautifulSoup, Tag

from ..config import (
    CAS_BASE_URL,
    CAS_LOGIN_URL,
    CAS_SERVICE_URL,
    DASHBOARD_PATH,
    LINK_CHOICE_PATH,
    LOGIN_LANDING_PATH,
    LOGON_NOTICE_PATH,
    LOGOUT_PATH,
    PIN_NODE_TIMEOUT,
    PORTAL_PATH,
    SESSION_COOKIE_NAME,
    SIGAA_BASE_URL,
    SIGAA_CHARSET,
    SIGAA_COOKIE_DOMAIN,
    USER_AGENT,
)
from ..exceptions import (
    AuthenticationFailed,
    LinkChoiceRequired,
    SessionExpired,
    SessionRenewed,
    SigaaParseError,
)
from ..models import AcademicLink, Credentials
from ..transport import SharedTransport
from ..utils.jsf import build_submit
from ..utils.parse_context import attach_parse_context, capture_parse_error
from ..utils.parsing import clean_text, lookup_key
from .links import LINKS_MARKER, parse_links

OnSessionRenewed = Callable[[str], None | Awaitable[None]]

# Só esta mensagem do CAS é senha errada; bloqueio, manutenção etc. são da origem.
_CAS_ERROR_SELECTOR = "#errors"
_CAS_INVALID_CREDENTIALS = "credenciais invalidas"
_LOGON_NOTICE_CONTINUE = "Continuar >>"

# Telas para onde o SIGAA joga quem chega sem sessão válida.
_CAS_LOGIN = httpx.URL(CAS_LOGIN_URL)
_FORM_CONTENT_TYPE = {"Content-Type": "application/x-www-form-urlencoded"}
_SIGAA_LOGIN_HOSTS = (httpx.URL(SIGAA_BASE_URL).host, httpx.URL(CAS_SERVICE_URL).host)
_SIGAA_LOGIN_PATHS = ("/sigaa/logar.do", "/sigaa/verTelaLogin.do")
_LOGIN_HOSTS = (_CAS_LOGIN.host, *_SIGAA_LOGIN_HOSTS)
_CAS_SERVICE = httpx.URL(CAS_SERVICE_URL)
_SIGAA = httpx.URL(SIGAA_BASE_URL)

_MAX_STREAM_REDIRECTS = 5
_MAX_LOGIN_REDIRECTS = 20
# Só o painel do discente autenticado tem este bloco.
_DASHBOARD_MARKER = 'id="perfil-docente"'


class Session:
    def __init__(
        self,
        http: httpx.AsyncClient,
        credentials: Credentials | None = None,
        session_token: str | None = None,
        on_session_renewed: OnSessionRenewed | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._http = http
        self._asset_transport = (
            SharedTransport(transport) if transport is not None else None
        )
        self._credentials = credentials
        self._on_session_renewed = on_session_renewed
        self._token: str | None = None
        self._lock = asyncio.Lock()
        # vínculos vistos no último login; vazio quando o SIGAA não pediu escolha
        self.links: list[AcademicLink] = []

        if session_token is not None:
            self._store_token(session_token)

    @property
    def token(self) -> str | None:
        return self._token

    async def authenticate(self) -> str:
        if self._token is not None:
            return self._token

        async with self._lock:
            if self._token is not None:
                return self._token
            return await self._login()

    async def renew(self) -> str:
        """Troca a sessão atual por uma nova, mesmo que ainda seja válida."""
        return await self._renew(stale_token=self._token)

    async def request(
        self,
        method: str,
        url: str,
        *,
        retry_on_renewal: bool = True,
        allow_renewal: bool = True,
        allow_redirect_response: bool = False,
        **kwargs: Any,
    ) -> httpx.Response:
        stale_token = await self.authenticate()
        kwargs = _encode_form(kwargs)

        response = await self._http.request(method, url, **kwargs)
        if not _is_unauthenticated(response):
            if not (allow_redirect_response and response.is_redirect):
                response.raise_for_status()
            return response

        await self._restore(stale_token, allow_renewal)
        # POSTs e leituras que dependem da turma aberta perdem seu estado no relogin.
        if method.upper() not in ("GET", "HEAD") or not retry_on_renewal:
            raise SessionRenewed("Refaça a operação com o estado da nova sessão.")

        response = await self._http.request(method, url, **kwargs)
        if _is_unauthenticated(response):
            raise SessionExpired(
                "Sessão continua inválida logo após o relogin — "
                f"o SIGAA devolveu {response.url}."
            )

        response.raise_for_status()
        return response

    @asynccontextmanager
    async def stream(
        self,
        method: str,
        url: str,
        *,
        allowed_hosts: Collection[str],
        allow_renewal: bool,
        **kwargs: Any,
    ) -> AsyncIterator[httpx.Response]:
        """Segue redirecionamentos só para `allowed_hosts`, validando cada destino."""
        stale_token = await self.authenticate()
        request = self._http.build_request(method, url, **_encode_form(kwargs))
        last_response: httpx.Response | None = None
        for _ in range(_MAX_STREAM_REDIRECTS + 1):
            response = await self._http.send(
                request, stream=True, follow_redirects=False
            )
            last_response = response
            try:
                if not _is_unauthenticated(response) and not response.is_redirect:
                    response.raise_for_status()
                    yield response
                    return
            finally:
                await response.aclose()
            if _is_unauthenticated(response):
                await self._restore(stale_token, allow_renewal)
                raise SessionRenewed("Refaça a operação com o estado da nova sessão.")
            with capture_parse_error(response, include_html=False):
                request = _redirect(response, allowed_hosts)
        raise attach_parse_context(
            SigaaParseError("Resposta excedeu o limite de redirecionamentos."),
            last_response,
            include_html=False,
        )

    async def get_static(self, path: str) -> httpx.Response:
        # Compartilha apenas o transporte. Set-Cookie da origem morre com este cliente.
        async with httpx.AsyncClient(
            base_url=SIGAA_BASE_URL,
            headers={"User-Agent": USER_AGENT},
            timeout=self._http.timeout,
            transport=self._asset_transport,
            follow_redirects=False,
        ) as client:
            return await client.get(path)

    async def get(self, url: str, **kwargs: Any) -> httpx.Response:
        return await self.request("GET", url, **kwargs)

    async def post(self, url: str, **kwargs: Any) -> httpx.Response:
        return await self.request("POST", url, **kwargs)

    async def logout(self) -> None:
        if self._token is None:
            return
        try:
            response = await self._http.get(LOGOUT_PATH)
            response.raise_for_status()
        finally:
            self._token = None
            self._http.cookies.clear()

    async def _restore(self, stale_token: str, allow_renewal: bool) -> None:
        if not allow_renewal:
            raise SessionExpired("Sessão expirou novamente durante a recuperação.")
        await self._renew(stale_token=stale_token)

    async def _renew(self, stale_token: str | None) -> str:
        async with self._lock:
            if self._token is not None and self._token != stale_token:
                return self._token
            if self._credentials is None:
                raise SessionExpired(
                    "Sessão expirada e o client foi construído sem credenciais "
                    "— não há como reautenticar."
                )
            token = await self._login()
            await self._notify(token)
            return token

    async def _login(self) -> str:
        if self._credentials is None:
            raise SessionExpired("Não há credenciais para iniciar outra sessão.")

        self._http.cookies.clear()
        self._token = None

        service = urlencode({"service": CAS_SERVICE_URL})
        try:
            async with asyncio.TaskGroup() as tasks:
                tasks.create_task(self._pin_node())
                page = await self._http.get(f"{CAS_LOGIN_URL}?{service}")
                page.raise_for_status()
        except ExceptionGroup as group:
            raise group.exceptions[0] from None

        with capture_parse_error(page):
            action, payload = _build_login_payload(
                page.text,
                base_url=str(page.url),
                registration=self._credentials.registration,
                password=self._credentials.password.get_secret_value(),
            )

        response = await self._follow_login(
            self._http.build_request("POST", action, data=payload)
        )

        token = self._read_token_from_jar()
        if token is None:
            raise attach_parse_context(
                SigaaParseError(
                    "Login aceito pelo CAS, mas o SIGAA não devolveu o cookie "
                    f"{SESSION_COOKIE_NAME} (fim do fluxo em {_bare_path(response.url)})."
                ),
                response,
            )

        self._token = token
        return token

    async def _pin_node(self) -> None:
        """Fixa o nó do SIGAA antes de validar o ticket, senão a validação cai
        num nó e a sessão em outro, que pede um novo ticket (~1,3 s cada).

        O balanceador só marca o nó (`appNN~` no JSESSIONID) na segunda visita.
        """
        # Só otimização: se falhar, o login segue sem o nó fixado.
        with suppress(httpx.HTTPError, TimeoutError):
            async with asyncio.timeout(PIN_NODE_TIMEOUT):
                for _ in range(2):
                    await self._http.get(PORTAL_PATH, follow_redirects=False)

    async def _choose_link(self, page: httpx.Response) -> httpx.Response:
        links = self.links = parse_links(page.text)
        wanted = self._credentials.link if self._credentials else None
        chosen = (
            links[0]
            if wanted is None and len(links) == 1
            else next((link for link in links if link.id == wanted), None)
        )
        if chosen is None:
            raise LinkChoiceRequired(links)
        url = page.url.join(chosen.path)
        if not _is_sigaa_page(url, LINK_CHOICE_PATH):
            raise SigaaParseError("Destino do vínculo não permitido.")
        return await self._follow_login(
            self._http.build_request("GET", url), choosing=True
        )

    async def _follow_login(
        self, request: httpx.Request, *, choosing: bool = False
    ) -> httpx.Response:
        """Segue o login até o redirecionamento para o painel, sem baixá-lo."""
        response: httpx.Response | None = None
        for _ in range(_MAX_LOGIN_REDIRECTS + 1):
            response = await self._http.send(request, follow_redirects=False)
            if not response.is_redirect:
                response.raise_for_status()
                if response.url.host == _CAS_LOGIN.host:
                    error = _cas_error(response.text)
                    if isinstance(error, SigaaParseError):
                        attach_parse_context(error, response)
                    raise error
                if (notice := _logon_notice_request(self._http, response)) is not None:
                    request = notice
                    continue
                break
            with capture_parse_error(response):
                target = _redirect(response, _LOGIN_HOSTS)
            url = _login_shortcut(target.url, origin=response.request.url)
            if _is_sigaa_page(url, DASHBOARD_PATH):
                if _is_sigaa_page(response.url, PORTAL_PATH):
                    return response
                break
            request = (
                target if url == target.url else self._http.build_request("GET", url)
            )
        else:
            raise attach_parse_context(
                SigaaParseError("Login excedeu o limite de redirecionamentos."),
                response,
            )

        if not response.is_redirect and LINKS_MARKER in response.text:
            if choosing:
                raise SigaaParseError("O SIGAA não aceitou o vínculo escolhido.")
            return await self._choose_link(response)
        # Um aviso ou um redirecionamento direto pode vir com um JSESSIONID anônimo.
        if _is_unauthenticated(response) or not await self._session_opened():
            raise attach_parse_context(
                SigaaParseError(
                    f"Login aceito pelo CAS, mas o SIGAA parou em {_bare_path(response.url)}."
                ),
                response,
            )
        return response

    async def _session_opened(self) -> bool:
        """Logado, o SIGAA chega ao painel; sem sessão, à tela de login."""
        return await self._portal_leads_to_dashboard() or await self._dashboard_opens()

    async def _dashboard_opens(self) -> bool:
        """Segunda prova, para contas em que o portal para antes (vários vínculos)."""
        page = await self._http.get(DASHBOARD_PATH, follow_redirects=False)
        return page.is_success and _DASHBOARD_MARKER in page.text

    async def _portal_leads_to_dashboard(self) -> bool:
        probe = await self._http.get(PORTAL_PATH, follow_redirects=False)
        if not probe.is_redirect:
            probe.raise_for_status()
            return False
        with capture_parse_error(probe):
            target = _redirect(probe, _LOGIN_HOSTS)
        return _is_sigaa_page(
            _login_shortcut(target.url, origin=probe.url), DASHBOARD_PATH
        )

    def _store_token(self, token: str) -> None:
        self._token = token
        self._http.cookies.set(
            SESSION_COOKIE_NAME, token, domain=SIGAA_COOKIE_DOMAIN, path="/"
        )

    def _read_token_from_jar(self) -> str | None:
        # O jar filtra pelo destino e envia primeiro o cookie de caminho mais específico.
        request = self._http.build_request("GET", DASHBOARD_PATH)
        for part in request.headers.get("cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == SESSION_COOKIE_NAME:
                return value or None
        return None

    async def _notify(self, token: str) -> None:
        if self._on_session_renewed is None:
            return
        result = self._on_session_renewed(token)
        if inspect.isawaitable(result):
            await result


def _encode_form(kwargs: dict[str, Any]) -> dict[str, Any]:
    """Envia o formulário no charset do SIGAA, como o navegador, e não em UTF-8."""
    data = kwargs.get("data")
    if not isinstance(data, Mapping) or kwargs.get("files"):
        return kwargs
    # Fora do charset, vira `&#8211;`, igual ao navegador.
    body = urlencode(data, encoding=SIGAA_CHARSET, errors="xmlcharrefreplace")
    headers = {**_FORM_CONTENT_TYPE, **(kwargs.get("headers") or {})}
    return {
        **{key: value for key, value in kwargs.items() if key != "data"},
        "content": body,
        "headers": headers,
    }


def _is_unauthenticated(response: httpx.Response) -> bool:
    url = (response.next_request or response.request).url
    path = _bare_path(url)
    if url.host == _CAS_LOGIN.host:
        return path == _CAS_LOGIN.path
    return url.host in _SIGAA_LOGIN_HOSTS and path in _SIGAA_LOGIN_PATHS


def _redirect(
    response: httpx.Response, allowed_hosts: Collection[str]
) -> httpx.Request:
    request = response.next_request
    if request is None:
        raise SigaaParseError("Redirecionamento sem destino.")
    # 307/308 após POST reenviariam o formulário para outro servidor.
    if request.method != "GET":
        raise SigaaParseError("Redirecionamento incompatível com o método.")
    url = request.url
    if (
        url.scheme != "https"
        or url.host not in allowed_hosts
        or url.port is not None
        or url.userinfo
    ):
        raise SigaaParseError(f"Destino de redirecionamento não permitido: {url.host}.")
    return request


def _login_shortcut(url: httpx.URL, origin: httpx.URL) -> httpx.URL:
    """Pula saltos do login que só repassam, sem mudar o destino final."""
    # 301 permanente: o navegador também guarda e vai direto ao SIGAA.
    if url.host == _CAS_SERVICE.host:
        url = url.copy_with(host=_SIGAA.host)
    # A página inicial só repassa ao portal; com parâmetros, ou vinda do portal, segue.
    if (
        _is_sigaa_page(url, LOGIN_LANDING_PATH)
        and not url.query
        and not _is_sigaa_page(origin, PORTAL_PATH)
    ):
        return _SIGAA.join(PORTAL_PATH)
    return url


def _bare_path(url: httpx.URL) -> str:
    return url.path.partition(";jsessionid=")[0]


def _is_sigaa_page(url: httpx.URL, path: str) -> bool:
    return url.host == _SIGAA.host and _bare_path(url) == path


def _logon_notice_request(
    http: httpx.AsyncClient, response: httpx.Response
) -> httpx.Request | None:
    """Se o SIGAA parou num aviso de logon, avança clicando em `Continuar >>`."""
    if not _is_sigaa_page(response.url, LOGON_NOTICE_PATH):
        return None
    soup = BeautifulSoup(response.text, "lxml")
    button = soup.find(
        "input", attrs={"type": "submit", "value": _LOGON_NOTICE_CONTINUE}
    )
    form = button.find_parent("form") if isinstance(button, Tag) else None
    if not isinstance(form, Tag):
        return None
    action, payload = build_submit(form, {}, _LOGON_NOTICE_CONTINUE)
    if not _is_sigaa_page(httpx.URL(action), LOGON_NOTICE_PATH):
        return None
    return http.build_request("POST", action, **_encode_form({"data": payload}))


def _cas_error(html: str) -> AuthenticationFailed | SigaaParseError:
    error = BeautifulSoup(html, "lxml").select_one(_CAS_ERROR_SELECTOR)
    message = clean_text(error) if error else None
    if message and _CAS_INVALID_CREDENTIALS in lookup_key(message):
        return AuthenticationFailed("Matrícula ou senha inválida.")
    return SigaaParseError(
        f"O CAS não liberou o login: {message or 'tela sem mensagem'}."
    )


def _build_login_payload(
    html: str, base_url: str, registration: str, password: str
) -> tuple[str, dict[str, str]]:
    form = BeautifulSoup(html, "lxml").find("form")
    if form is None:
        raise SigaaParseError("Formulário de login não encontrado na tela do CAS.")

    payload: dict[str, str] = {}
    has_user = has_password = False

    for field in form.find_all("input"):
        name = field.get("name")
        if not name:
            continue
        kind = (field.get("type") or "text").lower()
        if kind == "password":
            payload[name] = password
            has_password = True
        elif kind == "text":
            payload[name] = registration
            has_user = True
        else:
            payload[name] = field.get("value", "")

    if not (has_user and has_password):
        raise SigaaParseError(
            "Campos de usuário/senha não encontrados no form do CAS "
            "— layout provavelmente mudou."
        )

    action = urljoin(base_url, form.get("action") or base_url)
    if not action.startswith(f"{CAS_BASE_URL}/"):
        raise SigaaParseError(f"Form do CAS envia as credenciais para fora: {action}.")
    return action, payload
