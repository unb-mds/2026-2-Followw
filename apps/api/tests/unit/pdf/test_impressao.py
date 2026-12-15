import asyncio
import base64
import json
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import httpx
import pytest

from api import pdf


class Socket:
    def __init__(self, name):
        self.name = name
        self.commands = []
        self.messages = asyncio.Queue()
        self.block = asyncio.Event()

    async def send(self, raw):
        command = json.loads(raw)
        self.commands.append(command)
        method = command["method"]
        params = command["params"]
        if method == "Page.setDocumentContent":
            self.html = params["html"]
            self.messages.put_nowait(
                {"method": "Page.loadEventFired", "sessionId": self.name}
            )
        if method == "Page.printToPDF":
            self.block.set()
            await asyncio.sleep(0)
        result = {
            "Target.createBrowserContext": {"browserContextId": self.name},
            "Target.createTarget": {"targetId": self.name},
            "Target.attachToTarget": {"sessionId": self.name},
            "Page.getFrameTree": {"frameTree": {"frame": {"id": "main"}}},
            "Page.printToPDF": {
                "data": base64.b64encode(
                    f"%PDF-1.7 {getattr(self, 'html', '')} %%EOF".encode()
                ).decode()
            },
        }
        self.messages.put_nowait(
            {"id": command["id"], "result": result.get(method, {})}
        )

    async def recv(self):
        return json.dumps(await self.messages.get())


async def test_dois_alunos_em_contextos_descartaveis(monkeypatch):
    sockets = [Socket("A"), Socket("B")]

    async def render(name):
        return await pdf._CDP(sockets[0 if name == "A" else 1]).render(name)

    monkeypatch.setattr(pdf, "_print", render)
    results = await asyncio.gather(pdf.render_pdf("A"), pdf.render_pdf("B"))
    for socket, data in zip(sockets, results, strict=True):
        assert data == f"%PDF-1.7 {socket.name} %%EOF".encode()
        commands = {cmd["method"]: cmd["params"] for cmd in socket.commands}
        assert commands["Target.createBrowserContext"]["disposeOnDetach"]
        assert commands["Target.createTarget"]["browserContextId"] == socket.name
        assert commands["Emulation.setScriptExecutionDisabled"]["value"]
        assert commands["Page.printToPDF"]["generateTaggedPDF"]
        assert (
            commands["Target.disposeBrowserContext"]["browserContextId"] == socket.name
        )


@pytest.mark.parametrize("cancel", [True, False])
async def test_cancelamento_e_timeout_liberam_contextos_e_vagas(monkeypatch, cancel):
    slots = asyncio.Semaphore(2)
    monkeypatch.setattr(pdf, "_SLOTS", slots)
    monkeypatch.setattr(pdf, "_PRINT_TIMEOUT", 2 if cancel else 0.05)
    sockets = [Socket("A"), Socket("B")]

    async def hang(name):
        socket = sockets[int(name)]
        send = socket.send

        async def delayed(raw):
            if json.loads(raw)["method"] == "Page.printToPDF":
                socket.block.set()
                await asyncio.Future()
            await send(raw)

        socket.send = delayed
        return await pdf._CDP(socket).render(name)

    monkeypatch.setattr(pdf, "_print", hang)
    tasks = [asyncio.create_task(pdf.render_pdf(str(i))) for i in range(2)]
    async with asyncio.timeout(1):
        for socket in sockets:
            await socket.block.wait()
    assert slots.locked()
    if cancel:
        for task in tasks:
            task.cancel()
    for task in tasks:
        with pytest.raises(asyncio.CancelledError if cancel else pdf.PrintUnavailable):
            await task
    for socket in sockets:
        assert socket.commands[-1]["method"] == "Target.disposeBrowserContext"
    monkeypatch.setattr(pdf, "_print", AsyncMock(return_value=b"ok"))
    assert await pdf.render_pdf("C") == b"ok"
    await slots.acquire()
    assert not slots.locked()
    slots.release()


async def test_redescobre_endpoint_apos_reinicio(monkeypatch, respx_mock):
    versions = respx_mock.get(f"{pdf.settings.chromium_url}/json/version").mock(
        side_effect=[
            httpx.Response(
                200,
                json={
                    "webSocketDebuggerUrl": f"ws://localhost/devtools/browser/{name}"
                },
            )
            for name in ("anterior", "novo")
        ]
    )
    opened = []

    @asynccontextmanager
    async def connect(uri, **kwargs):
        opened.append(uri.split("/")[-1])
        if opened[-1] == "anterior":
            raise ConnectionResetError
        yield Socket("novo")

    monkeypatch.setattr(pdf, "connect", connect)
    with pytest.raises(pdf.PrintUnavailable):
        await pdf.render_pdf("A")
    assert await pdf.render_pdf("B") == b"%PDF-1.7 B %%EOF"
    assert opened == ["anterior", "novo"]
    assert versions.call_count == 2
