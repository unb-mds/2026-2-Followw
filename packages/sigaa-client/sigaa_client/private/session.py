import asyncio
import inspect
from collections.abc import AsyncIterator, Awaitable, Callable, Collection, Mapping
from contextlib import asynccontextmanager, suppress
from typing import Any
from urllib.parse import urlencode, urljoin

import httpx
from bs4 import BeautifulSoup

from ..config import (
    CAS_BASE_URL,
    CAS_LOGIN_URL,
    CAS_SERVICE_URL,
    DASHBOARD_PATH,
    LOGIN_LANDING_PATH,
    LOGOUT_PATH,
    PORTAL_PATH,
    SESSION_COOKIE_NAME,
    SIGAA_BASE_URL,
    SIGAA_CHARSET,
    SIGAA_COOKIE_DOMAIN,
)
from ..exceptions import (
    AuthenticationFailed,
    SessionExpired,
    SessionRenewed,
    SigaaParseError,
)
from ..models import Credentials
from ..utils.parsing import clean_text, lookup_key

OnSessionRenewed = Callable[[str], None | Awaitable[None]]

# Só esta mensagem do CAS é senha errada; bloqueio, manutenção etc. são da origem.
_CAS_ERROR_SELECTOR = "#errors"
_CAS_INVALID_CREDENTIALS = "credenciais invalidas"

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


class Session:
    def __init__(
        self,
        http: httpx.AsyncClient,
        credentials: Credentials | None = None,
        session_token: str | None = None,
        on_session_renewed: OnSessionRenewed | None = None,
    ) -> None:
        self._http = http
        self._credentials = credentials
        self._on_session_renewed = on_session_renewed
        self._token: str | None = None
        self._lock = asyncio.Lock()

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
        for _ in range(_MAX_STREAM_REDIRECTS + 1):
            response = await self._http.send(
                request, stream=True, follow_redirects=False
            )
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
            request = _redirect(response, allowed_hosts)
        raise SigaaParseError("Resposta excedeu o limite de redirecionamentos.")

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
        page, _ = await _gather(
            self._http.get(f"{CAS_LOGIN_URL}?{service}"), self._pin_node()
        )
        page.raise_for_status()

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
            raise SigaaParseError(
                "Login aceito pelo CAS, mas o SIGAA não devolveu o cookie "
                f"{SESSION_COOKIE_NAME} (fim do fluxo em {response.url})."
            )

        self._token = token
        return token

    async def _pin_node(self) -> None:
        """Fixa o nó do SIGAA antes de validar o ticket, senão a validação cai
        num nó e a sessão em outro, que pede um novo ticket (~1,3 s cada).

        O balanceador só marca o nó (`appNN~` no JSESSIONID) na segunda visita.
        """
        # Só otimização: se falhar, o login segue sem o nó fixado.
        with suppress(httpx.HTTPError):
            for _ in range(2):
                await self._http.get(PORTAL_PATH, follow_redirects=False)

    async def _follow_login(self, request: httpx.Request) -> httpx.Response:
        """Segue o login até o redirecionamento para o portal, sem baixar a página.

        Se o SIGAA parar antes, numa tela fora do login (um aviso, por exemplo), o
        portal confirma se a sessão abriu: o JSESSIONID do `_pin_node` já está no
        jar e o SIGAA autentica esse mesmo ID, sem emitir outro.
        """
        for _ in range(_MAX_LOGIN_REDIRECTS + 1):
            response = await self._http.send(request, follow_redirects=False)
            if not response.is_redirect:
                response.raise_for_status()
                if response.url.host == _CAS_LOGIN.host:
                    raise _cas_error(response.text)
                # O CAS aceitou a senha: se o SIGAA não abriu a sessão, a falha é dele.
                if _is_unauthenticated(response) or not await self._session_opened():
                    raise SigaaParseError(
                        f"Login aceito pelo CAS, mas o SIGAA parou em {response.url}."
                    )
                return response
            target = _redirect(response, _LOGIN_HOSTS)
            url = _login_shortcut(target.url, origin=response.request.url)
            if _is_sigaa_page(url, DASHBOARD_PATH):
                return response
            request = (
                target if url == target.url else self._http.build_request("GET", url)
            )
        raise SigaaParseError("Login excedeu o limite de redirecionamentos.")

    async def _session_opened(self) -> bool:
        """Logado, o portal manda ao painel; sem sessão, ao login do CAS."""
        probe = await self._http.get(PORTAL_PATH, follow_redirects=False)
        if not probe.is_redirect:
            probe.raise_for_status()
        return not _is_unauthenticated(probe)

    def _store_token(self, token: str) -> None:
        self._token = token
        self._http.cookies.set(
            SESSION_COOKIE_NAME, token, domain=SIGAA_COOKIE_DOMAIN, path="/"
        )

    def _read_token_from_jar(self) -> str | None:
        for cookie in self._http.cookies.jar:
            domain = cookie.domain.lstrip(".")
            if cookie.name == SESSION_COOKIE_NAME and (
                domain == SIGAA_COOKIE_DOMAIN
                or domain.endswith(f".{SIGAA_COOKIE_DOMAIN}")
            ):
                return cookie.value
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


async def _gather[A, B](first: Awaitable[A], second: Awaitable[B]) -> tuple[A, B]:
    """Como `gather`, mas a falha de uma cancela a outra e espera ela acabar."""
    tasks = asyncio.ensure_future(first), asyncio.ensure_future(second)
    try:
        return await asyncio.gather(*tasks)
    except BaseException:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        raise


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
