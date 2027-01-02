import json
import logging
import re
import traceback
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime
from pathlib import Path
from time import perf_counter
from typing import Any
from urllib.parse import unquote, urlsplit, urlunsplit
from uuid import uuid4
from weakref import WeakSet

import httpx
from sigaa_client import SigaaParseError
from sigaa_client.config import (
    CAS_LOGIN_URL,
    CAS_SERVICE_URL,
    CLASSROOM_HOME_PATH,
    CLASSROOMS_PATH,
    DASHBOARD_PATH,
    INSTITUTIONAL_EVALUATION_QUESTIONNAIRE_PATH,
    LINK_CHOICE_PATH,
    LINKS_PATH,
    LOGIN_LANDING_PATH,
    LOGON_NOTICE_PATH,
    LOGOUT_PATH,
    PARTICIPANTS_PATH,
    PORTAL_PATH,
    PROFILE_EDIT_PATH,
    VACATION_ENROLLMENT_TERM_PATH,
)
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_context: ContextVar[dict | None] = ContextVar("log_context", default=None)
_log = logging.getLogger("followw")
_log.setLevel(logging.INFO)
# O runtime pode ter um handler raiz; a saída JSON já é emitida pelo nosso.
_log.propagate = False
if not _log.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(message)s"))
    _log.addHandler(_handler)

# Só metadados operacionais; nunca objetos, payloads, URLs ou textos de exceções.
# As exceções são `sigaa_message` e `receipt_statuses`.
_FIELDS = {
    "request_id",
    "method",
    "route",
    "status_code",
    "receipt_statuses",
    "duration_ms",
    "lock_wait_ms",
    "lock_held_ms",
    "error_type",
    "origin_status_code",
    "origin_method",
    "origin_path",
    "task",
    "tasks",
    "job_id",
    "deduplication_source",
    "attempt",
    "step_count",
    "job_count",
    "failed_count",
    "skipped_count",
    "skipped_subjects",
    "course_count",
    "reused_session",
    "error_file",
    "error_function",
    "error_line",
    "reason",
    "sigaa_message",
    "course_id",
    "entry_semester",
    "curriculum_sigaa_id",
    "curriculum_code",
    "curriculum_valid_from",
    "curriculum_match",
    "transcript_synced",
    "grade_conflicts",
    "resolved_conflicts",
    "unresolved_conflicts",
    "conflict_reasons",
    "wrapped_total",
    "wrapped_synced",
    "wrapped_grades_synced",
    "wrapped_pending_frequency",
    "wrapped_pending_members",
    "wrapped_missing_faculty",
    "wrapped_unavailable_members",
}


# Somente caminhos fixos, sem identificadores da URL, sessão ou parâmetros.
_ORIGIN_PATHS = {
    urlsplit(path).path
    for path in (
        CAS_LOGIN_URL,
        CAS_SERVICE_URL,
        CLASSROOM_HOME_PATH,
        CLASSROOMS_PATH,
        DASHBOARD_PATH,
        INSTITUTIONAL_EVALUATION_QUESTIONNAIRE_PATH,
        LINK_CHOICE_PATH,
        LINKS_PATH,
        LOGIN_LANDING_PATH,
        LOGON_NOTICE_PATH,
        LOGOUT_PATH,
        PARTICIPANTS_PATH,
        PORTAL_PATH,
        PROFILE_EDIT_PATH,
        VACATION_ENROLLMENT_TERM_PATH,
    )
}

_REDACTED = "[REDACTED]"
_INPUT_TAG_RE = re.compile(r"""<input\b(?:"[^"]*"|'[^']*'|[^>"'])*>""", re.IGNORECASE)
_SENSITIVE_INPUT_TYPE_RE = re.compile(
    r"""(?<=[\s"'])type\s*=\s*(?:"(?:hidden|password)"|'(?:hidden|password)'|(?:hidden|password)(?=[\s/>]))""",
    re.IGNORECASE,
)
_INPUT_VALUE_RE = re.compile(
    r"""(?<=[\s"'])(value\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s"'=<>`/]+)""",
    re.IGNORECASE,
)
_JSESSIONID_RE = re.compile(r"(;jsessionid=)([^\"'\s<>?#&;),}\\]+)", re.IGNORECASE)
_SENSITIVE_QUERY_KEYS = frozenset(
    {
        "ticket",
        "token",
        "access_token",
        "refresh_token",
        "id_token",
        "password",
        "senha",
        "secret",
        "session",
        "jsessionid",
        "cookie",
        "auth",
        "authorization",
        "key",
        "api_key",
        "csrf",
        "lt",
        "execution",
    }
)
_SENSITIVE_QUERY_FRAGMENTS = ("token", "secret", "password", "senha", "ticket")
_logged_parse_errors: WeakSet[SigaaParseError] = WeakSet()


def route_template(scope: Mapping[str, Any]) -> str | None:
    # Routers incluídos no FastAPI guardam o caminho completo neste contexto.
    matched = scope.get("fastapi", {}).get("effective_route_context")
    return getattr(matched or scope.get("route"), "path_format", None)


def _redact_jsessionid(value: str) -> str:
    return _JSESSIONID_RE.sub(rf"\1{_REDACTED}", value)


def _redact_input_tag(match: re.Match[str]) -> str:
    tag = match.group(0)
    if not _SENSITIVE_INPUT_TYPE_RE.search(tag):
        return tag
    return _INPUT_VALUE_RE.sub(rf'\1"{_REDACTED}"', tag)


def sanitize_sigaa_html(html: str) -> str:
    return _redact_jsessionid(_INPUT_TAG_RE.sub(_redact_input_tag, html))


def _is_sensitive_query_key(key: str) -> bool:
    lower = key.casefold()
    return lower in _SENSITIVE_QUERY_KEYS or any(
        fragment in lower for fragment in _SENSITIVE_QUERY_FRAGMENTS
    )


def _sanitize_query(query: str) -> str:
    if not query:
        return ""
    sanitized: list[str] = []
    for pair in query.split("&"):
        key, sep, value = pair.partition("=")
        if _is_sensitive_query_key(unquote(key)):
            sanitized.append(f"{key}={_REDACTED}" if sep else key)
        elif sep:
            sanitized.append(f"{key}={_redact_jsessionid(value)}")
        else:
            sanitized.append(_redact_jsessionid(pair))
    return "&".join(sanitized)


def sanitize_sigaa_url(url: str) -> str:
    parts = urlsplit(url)
    netloc = parts.netloc
    if "@" in netloc:
        _, host = netloc.rsplit("@", 1)
        netloc = f"{_REDACTED}@{host}"
    return urlunsplit(
        (
            parts.scheme,
            netloc,
            _redact_jsessionid(parts.path),
            _sanitize_query(parts.query),
            _redact_jsessionid(parts.fragment),
        )
    )


def find_error[T: BaseException](error: BaseException, kind: type[T]) -> T | None:
    seen: set[int] = set()
    current: BaseException | None = error
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        if isinstance(current, kind):
            return current
        current = current.__cause__
    return None


def log_parse_error(error: BaseException, *, route: str | None = None) -> None:
    """Emite `sigaa.parse_failed` uma única vez por instância de `SigaaParseError`."""
    parse_error = find_error(error, SigaaParseError)
    if parse_error is None or parse_error in _logged_parse_errors:
        return
    _logged_parse_errors.add(parse_error)

    raw_context = dict(_context.get() or {})
    if route is not None:
        raw_context["route"] = route
    context = {
        key: value
        for key, value in raw_context.items()
        if key in _FIELDS and type(value) in (str, int, float, bool, type(None))
    }
    payload: dict[str, Any] = {
        **context,
        **error_fields(parse_error),
        "error_message": _redact_jsessionid(str(parse_error)),
        "error_traceback": _redact_jsessionid(
            "".join(
                traceback.format_exception(
                    type(parse_error), parse_error, parse_error.__traceback__
                )
            )
        ),
    }
    if parse_error.method is not None:
        payload["sigaa_method"] = parse_error.method
    if parse_error.status_code is not None:
        payload["sigaa_status_code"] = parse_error.status_code
    if parse_error.url is not None:
        payload["sigaa_url"] = sanitize_sigaa_url(parse_error.url)
    if parse_error.redirect_path is not None:
        payload["sigaa_redirect_path"] = parse_error.redirect_path
    if parse_error.html is not None:
        payload["sigaa_html"] = sanitize_sigaa_html(parse_error.html)
    if parse_error.pdf_excerpt is not None:
        payload["sigaa_pdf_line"] = parse_error.pdf_line
        payload["sigaa_pdf_excerpt"] = parse_error.pdf_excerpt

    _log.log(
        logging.ERROR,
        json.dumps(
            {
                "timestamp": datetime.now(UTC).isoformat(),
                "level": logging.getLevelName(logging.ERROR),
                "event": "sigaa.parse_failed",
                **payload,
            },
            ensure_ascii=False,
        ),
    )


def error_fields(error: BaseException) -> dict:
    fields: dict[str, str | int] = {"error_type": type(error).__name__}
    origin = find_error(error, httpx.HTTPError)
    if isinstance(origin, httpx.HTTPStatusError):
        fields["origin_status_code"] = origin.response.status_code
    if origin is not None:
        try:
            request = origin.request
        except RuntimeError:
            pass  # O httpx pode falhar antes de associar a requisição.
        else:
            fields["origin_method"] = request.method
            path = request.url.path.partition(";")[0]
            if path in _ORIGIN_PATHS:
                fields["origin_path"] = path
    frame = error.__traceback__
    if frame is not None:
        while frame.tb_next is not None:
            frame = frame.tb_next
        fields.update(
            error_file=Path(frame.tb_frame.f_code.co_filename).name,
            error_function=frame.tb_frame.f_code.co_name,
            error_line=frame.tb_lineno,
        )
    return fields


def event(name: str, *, level: int = logging.INFO, **fields) -> None:
    context = {
        key: value
        for key, value in ((_context.get() or {}) | fields).items()
        if key in _FIELDS and type(value) in (str, int, float, bool, type(None))
    }
    _log.log(
        level,
        json.dumps(
            {
                "timestamp": datetime.now(UTC).isoformat(),
                "level": logging.getLevelName(level),
                "event": name,
                **context,
            }
        ),
    )


def log_result(**fields) -> None:
    """Acrescenta dados apenas ao encerramento da tarefa ou requisição atual."""
    if (context := _context.get()) is not None:
        _context.set(context | {"_result": context.get("_result", {}) | fields})


def _result_fields() -> dict:
    return (_context.get() or {}).get("_result", {})


@contextmanager
def operation(name: str, **fields) -> Iterator[None]:
    token = _context.set((_context.get() or {}) | fields | {"_result": {}})
    started = perf_counter()
    event(f"{name}.started")
    try:
        yield
    except BaseException as error:
        log_parse_error(error)
        event(
            f"{name}.failed",
            level=logging.WARNING,
            **(_result_fields() | error_fields(error)),
            duration_ms=round((perf_counter() - started) * 1000, 2),
        )
        raise
    else:
        event(
            f"{name}.completed",
            **_result_fields(),
            duration_ms=round((perf_counter() - started) * 1000, 2),
        )
    finally:
        _context.reset(token)


class RequestLoggingMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        token = _context.set({"request_id": uuid4().hex, "method": scope["method"]})
        started = perf_counter()
        status_code = 500
        completed = False

        def complete() -> None:
            nonlocal completed
            completed = True
            event(
                "request.completed",
                **_result_fields(),
                route=route_template(scope),
                status_code=status_code,
                duration_ms=round((perf_counter() - started) * 1000, 2),
            )

        async def logged_send(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)
            # A requisição termina no último byte; os jobs vêm depois.
            if message["type"] == "http.response.body" and not message.get("more_body"):
                complete()

        event("request.started")
        try:
            await self.app(scope, receive, logged_send)
        except BaseException as error:
            log_parse_error(error, route=route_template(scope))
            event("request.failed", level=logging.ERROR, **error_fields(error))
            raise
        finally:
            if not completed:
                complete()
            _context.reset(token)
