import asyncio
import base64
import json
import logging
from collections.abc import Awaitable, Callable
from contextlib import suppress
from contextvars import ContextVar
from urllib.parse import urlsplit

import httpx
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import (
    ConnectionClosed,
    InvalidHandshake,
    InvalidURI,
    PayloadTooBig,
    WebSocketException,
)

from api.core.config import settings
from api.logger import error_fields, event, operation

_QUEUE_TIMEOUT = 5
_PRINT_TIMEOUT = 12
_MAX_IN_FLIGHT = 25
_SLOTS = asyncio.Semaphore(2)
_in_flight = 0
_print_stage: ContextVar[str] = ContextVar("pdf_print_stage", default="print")
# O log de depuração de websockets inclui o conteúdo dos frames.
_socket_log = logging.getLogger("pdf.cdp")
_socket_log.disabled = True


class PrintUnavailable(Exception):
    def __init__(self, reason: str = "print_failed", *, stage: str | None = None):
        super().__init__(reason)
        self.reason = reason
        self.stage = stage


def _classify(error: BaseException, stage: str) -> str:
    if isinstance(error, PrintUnavailable):
        return error.reason
    if stage == "queue" and isinstance(error, TimeoutError):
        return "queue_timeout"
    if isinstance(error, (TimeoutError, httpx.TimeoutException)):
        return (
            f"{stage}_timeout" if stage in ("discovery", "connect") else "print_timeout"
        )
    if isinstance(error, PayloadTooBig) or (
        isinstance(error, ConnectionClosed)
        and isinstance(error.__cause__, PayloadTooBig)
    ):
        return "pdf_too_large"
    if stage == "decode_pdf" and isinstance(error, (ValueError, KeyError, TypeError)):
        return "invalid_pdf"
    if stage == "discovery":
        if isinstance(error, (httpx.ConnectError, OSError)):
            return "chromium_unreachable"
        if isinstance(
            error,
            (httpx.HTTPStatusError, ValueError, KeyError, TypeError, AttributeError),
        ):
            return "invalid_discovery_response"
        return "discovery_failed"
    if stage == "connect" and isinstance(
        error, (OSError, InvalidHandshake, InvalidURI)
    ):
        return "cdp_connect_failed"
    if isinstance(error, (ConnectionClosed, ConnectionError)):
        return "connection_closed"
    if isinstance(error, WebSocketException):
        return "cdp_transport_error"
    if isinstance(error, (ValueError, KeyError, TypeError, AttributeError)):
        return "invalid_cdp_response"
    return "print_failed"


class _CDP:
    """Uma conexão por pedido. O Chromium elimina o contexto se a conexão cair."""

    def __init__(self, socket: ClientConnection):
        self.socket = socket
        self.sequence = 0
        self.session: str | None = None
        self.loaded = False

    async def receive(self) -> dict:
        message = json.loads(await self.socket.recv())
        if (
            message.get("sessionId") == self.session
            and message.get("method") == "Page.loadEventFired"
        ):
            self.loaded = True
        return message

    async def call(self, method: str, **params) -> dict:
        _print_stage.set(method)
        self.sequence += 1
        command = {"id": self.sequence, "method": method, "params": params}
        if self.session:
            command["sessionId"] = self.session
        await self.socket.send(json.dumps(command, ensure_ascii=False))
        while True:
            reply = await self.receive()
            if reply.get("id") == self.sequence:
                if "error" in reply:
                    raise PrintUnavailable("cdp_error", stage=method)
                return reply["result"]

    async def render(self, html: str) -> bytes:
        context = await self.call("Target.createBrowserContext", disposeOnDetach=True)
        context_id = context["browserContextId"]
        try:
            page = await self.call(
                "Target.createTarget", url="about:blank", browserContextId=context_id
            )
            attached = await self.call(
                "Target.attachToTarget", targetId=page["targetId"], flatten=True
            )
            self.session = attached["sessionId"]
            await self.call("Emulation.setScriptExecutionDisabled", value=True)
            await self.call("Network.enable")
            await self.call(
                "Network.setBlockedURLs",
                urls=[
                    "http://*",
                    "https://*",
                    "file://*",
                    "ftp://*",
                    "ws://*",
                    "wss://*",
                ],
            )
            await self.call("Page.enable")
            tree = await self.call("Page.getFrameTree")
            self.loaded = False
            await self.call(
                "Page.setDocumentContent",
                frameId=tree["frameTree"]["frame"]["id"],
                html=html,
            )
            _print_stage.set("Page.loadEventFired")
            while not self.loaded:
                await self.receive()
            result = await self.call(
                "Page.printToPDF",
                landscape=False,
                paperWidth=210 / 25.4,
                paperHeight=297 / 25.4,
                preferCSSPageSize=True,
                printBackground=True,
                generateTaggedPDF=True,
                displayHeaderFooter=False,
            )
            _print_stage.set("decode_pdf")
            pdf = base64.b64decode(result["data"], validate=True)
            if not pdf.startswith(b"%PDF-") or not pdf.rstrip().endswith(b"%%EOF"):
                raise PrintUnavailable("invalid_pdf", stage="decode_pdf")
            return pdf
        finally:
            self.session = None
            previous_stage = _print_stage.get()
            try:
                with suppress(TimeoutError, WebSocketException, PrintUnavailable):
                    async with asyncio.timeout(1):
                        await self.call(
                            "Target.disposeBrowserContext", browserContextId=context_id
                        )
            finally:
                _print_stage.set(previous_stage)


async def _print(html: str) -> bytes:
    # Redescobre o endpoint a cada pedido, inclusive após reinício do navegador.
    _print_stage.set("discovery")
    origin = urlsplit(settings.chromium_url)
    async with httpx.AsyncClient(trust_env=False) as client:
        version = await client.get(
            f"{settings.chromium_url.rstrip('/')}/json/version",
            headers={"Host": "localhost"},
        )
        version.raise_for_status()
        path = urlsplit(version.json()["webSocketDebuggerUrl"]).path
    if not path.startswith("/devtools/browser/"):
        raise PrintUnavailable("invalid_endpoint", stage="discovery")
    port = origin.port or 80
    # O Chromium exige IP ou localhost no Host. O destino TCP vem só da configuração.
    _print_stage.set("connect")
    async with connect(
        f"ws://localhost:{port}{path}",
        host=origin.hostname,
        port=port,
        proxy=None,
        max_size=16 * 1024 * 1024,
        close_timeout=1,
        logger=_socket_log,
    ) as socket:
        return await _CDP(socket).render(html)


async def render_pdf(
    source: str | Callable[[], Awaitable[str]], *, document: str | None = None
) -> bytes:
    global _in_flight
    # Reserva antes do primeiro await, inclusive enquanto o SIGAA prepara o relatório.
    if _in_flight >= _MAX_IN_FLIGHT:
        stage = "before_sigaa" if callable(source) else "queue"
        event(
            "report.failed",
            level=logging.WARNING,
            document=document,
            reason="queue_full",
            stage=stage,
            in_flight=_in_flight,
        )
        raise PrintUnavailable("queue_full", stage=stage)
    _in_flight += 1
    try:
        html = await source() if callable(source) else source
        return await _queued_print(html, document)
    finally:
        _in_flight -= 1


async def _queued_print(html: str, document: str | None) -> bytes:
    token = _print_stage.set("queue")
    try:
        with operation("report.queue", document=document):
            async with asyncio.timeout(_QUEUE_TIMEOUT):
                await _SLOTS.acquire()
        try:
            _print_stage.set("print")
            with operation("report.print", document=document):
                async with asyncio.timeout(_PRINT_TIMEOUT):
                    return await _print(html)
        finally:
            _SLOTS.release()
    except (
        asyncio.CancelledError,
        PrintUnavailable,
        OSError,
        httpx.HTTPError,
        WebSocketException,
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
    ) as error:
        stage = _print_stage.get()
        if isinstance(error, PrintUnavailable) and error.stage:
            stage = error.stage
        cancelled = isinstance(error, asyncio.CancelledError)
        reason = "client_cancelled" if cancelled else _classify(error, stage)
        event(
            "report.failed",
            level=logging.WARNING,
            document=document,
            reason=reason,
            stage=stage,
            in_flight=_in_flight,
            **error_fields(error),
        )
        if cancelled:
            raise
        raise PrintUnavailable(reason, stage=stage) from None
    finally:
        _print_stage.reset(token)
