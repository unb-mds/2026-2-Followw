import asyncio
import base64
import json
import logging
from contextlib import suppress
from urllib.parse import urlsplit

import httpx
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import WebSocketException

from api.core.config import settings
from api.logger import operation

_QUEUE_TIMEOUT = 5
_PRINT_TIMEOUT = 12
_SLOTS = asyncio.Semaphore(2)
# O log de depuração de websockets inclui o conteúdo dos frames.
_socket_log = logging.getLogger("pdf.cdp")
_socket_log.disabled = True


class PrintUnavailable(Exception):
    pass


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
        self.sequence += 1
        command = {"id": self.sequence, "method": method, "params": params}
        if self.session:
            command["sessionId"] = self.session
        await self.socket.send(json.dumps(command, ensure_ascii=False))
        while True:
            reply = await self.receive()
            if reply.get("id") == self.sequence:
                if "error" in reply:
                    raise PrintUnavailable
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
            pdf = base64.b64decode(result["data"], validate=True)
            if not pdf.startswith(b"%PDF-") or not pdf.rstrip().endswith(b"%%EOF"):
                raise PrintUnavailable
            return pdf
        finally:
            self.session = None
            with suppress(TimeoutError, WebSocketException, PrintUnavailable):
                async with asyncio.timeout(1):
                    await self.call(
                        "Target.disposeBrowserContext", browserContextId=context_id
                    )


async def _print(html: str) -> bytes:
    # Redescobre o endpoint a cada pedido, inclusive após reinício do navegador.
    origin = urlsplit(settings.chromium_url)
    async with httpx.AsyncClient(trust_env=False) as client:
        version = await client.get(
            f"{settings.chromium_url.rstrip('/')}/json/version",
            headers={"Host": "localhost"},
        )
        version.raise_for_status()
        path = urlsplit(version.json()["webSocketDebuggerUrl"]).path
    if not path.startswith("/devtools/browser/"):
        raise PrintUnavailable
    port = origin.port or 80
    # O Chromium exige IP ou localhost no Host. O destino TCP vem só da configuração.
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


async def render_pdf(html: str) -> bytes:
    try:
        with operation("report.queue"):
            async with asyncio.timeout(_QUEUE_TIMEOUT):
                await _SLOTS.acquire()
        try:
            with operation("report.print"):
                async with asyncio.timeout(_PRINT_TIMEOUT):
                    return await _print(html)
        finally:
            _SLOTS.release()
    except (
        OSError,
        httpx.HTTPError,
        WebSocketException,
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
    ):
        raise PrintUnavailable from None
