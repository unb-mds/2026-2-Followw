import asyncio
import base64
import json
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import httpx
import pytest
from websockets.exceptions import ConnectionClosedError, PayloadTooBig
from websockets.frames import Close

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


async def test_fila_cheia_rejeita_imediatamente_e_libera_ao_terminar(monkeypatch):
    monkeypatch.setattr(pdf, "_SLOTS", asyncio.Semaphore(1))
    monkeypatch.setattr(pdf, "_MAX_IN_FLIGHT", 2)
    monkeypatch.setattr(pdf, "_QUEUE_TIMEOUT", 5)
    started = asyncio.Event()
    release = asyncio.Event()

    async def slow(_html: str) -> bytes:
        started.set()
        await release.wait()
        return b"%PDF-1.7 ok %%EOF"

    monkeypatch.setattr(pdf, "_print", slow)
    first = asyncio.create_task(pdf.render_pdf("1"))
    await started.wait()
    second = asyncio.create_task(pdf.render_pdf("2"))
    await asyncio.sleep(0)
    assert pdf._in_flight == 2

    async with asyncio.timeout(0.5):
        with pytest.raises(pdf.PrintUnavailable):
            await pdf.render_pdf("3")

    release.set()
    assert await asyncio.gather(first, second) == [b"%PDF-1.7 ok %%EOF"] * 2
    assert pdf._in_flight == 0


def _report_failures(caplog):
    return [
        entry
        for record in caplog.records
        if record.name == "followw"
        and (entry := json.loads(record.message))["event"] == "report.failed"
    ]


async def test_timeout_na_fila(monkeypatch, caplog):
    monkeypatch.setattr(pdf, "_SLOTS", asyncio.Semaphore(0))
    monkeypatch.setattr(pdf, "_QUEUE_TIMEOUT", 0.01)
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A", document="grades")
    assert exc.value.reason == "queue_timeout"
    assert (
        _report_failures(caplog)[-1].items()
        >= {
            "document": "grades",
            "reason": "queue_timeout",
            "stage": "queue",
        }.items()
    )


async def test_timeout_ao_imprimir_preserva_etapa(monkeypatch, caplog):
    monkeypatch.setattr(pdf, "_SLOTS", asyncio.Semaphore(1))
    monkeypatch.setattr(pdf, "_PRINT_TIMEOUT", 0.05)

    async def hang_on_print(_html: str) -> bytes:
        socket = Socket("T")
        send = socket.send

        async def delayed(raw: str) -> None:
            if json.loads(raw)["method"] == "Page.printToPDF":
                await asyncio.Future()
            await send(raw)

        socket.send = delayed
        return await pdf._CDP(socket).render(_html)

    monkeypatch.setattr(pdf, "_print", hang_on_print)
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A", document="enrollment-certificate")
    assert (exc.value.reason, exc.value.stage) == ("print_timeout", "Page.printToPDF")
    assert _report_failures(caplog)[-1]["stage"] == "Page.printToPDF"


async def test_erro_cdp_nao_expoe_resposta(monkeypatch, caplog):
    async def cdp_error(_html: str) -> bytes:
        socket = Socket("E")
        send = socket.send

        async def fail(raw: str) -> None:
            command = json.loads(raw)
            if command["method"] == "Page.printToPDF":
                socket.messages.put_nowait(
                    {
                        "id": command["id"],
                        "error": {"code": -32000, "message": "segredo-cdp"},
                    }
                )
                return
            await send(raw)

        socket.send = fail
        return await pdf._CDP(socket).render(_html)

    monkeypatch.setattr(pdf, "_PRINT_TIMEOUT", 2)
    monkeypatch.setattr(pdf, "_print", cdp_error)
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert (exc.value.reason, exc.value.stage) == ("cdp_error", "Page.printToPDF")
    assert "segredo-cdp" not in caplog.text


@pytest.mark.parametrize("wrapped", [False, True])
async def test_pdf_grande_direto_ou_encapsulado_pelo_websocket(monkeypatch, wrapped):
    error = PayloadTooBig(17, 16)
    if wrapped:
        closed = ConnectionClosedError(None, Close(1009, ""))
        closed.__cause__ = error
        error = closed
    monkeypatch.setattr(pdf, "_print", AsyncMock(side_effect=error))
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert exc.value.reason == "pdf_too_large"


async def test_pdf_corrompido(monkeypatch):
    async def bad_pdf(_html: str) -> bytes:
        socket = Socket("B")
        send = socket.send

        async def corrupt(raw: str) -> None:
            command = json.loads(raw)
            if command["method"] == "Page.printToPDF":
                socket.messages.put_nowait(
                    {
                        "id": command["id"],
                        "result": {"data": base64.b64encode(b"nope").decode()},
                    }
                )
                return
            await send(raw)

        socket.send = corrupt
        return await pdf._CDP(socket).render(_html)

    monkeypatch.setattr(pdf, "_print", bad_pdf)
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert (exc.value.reason, exc.value.stage) == ("invalid_pdf", "decode_pdf")


async def test_fila_cheia_registra_ocupacao(monkeypatch, caplog):
    monkeypatch.setattr(pdf, "_in_flight", pdf._MAX_IN_FLIGHT)
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A", document="grades")
    assert (exc.value.reason, exc.value.stage) == ("queue_full", "queue")
    assert _report_failures(caplog)[-1]["in_flight"] == pdf._MAX_IN_FLIGHT


async def test_descoberta_indisponivel_lenta_ou_invalida(respx_mock, caplog):
    route = respx_mock.get(f"{pdf.settings.chromium_url}/json/version")
    route.mock(side_effect=httpx.ConnectError("segredo-url"))
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert (exc.value.reason, exc.value.stage) == ("chromium_unreachable", "discovery")
    assert "segredo-url" not in caplog.text

    route.mock(side_effect=httpx.ReadTimeout("slow"))
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert (exc.value.reason, exc.value.stage) == ("discovery_timeout", "discovery")

    route.mock(
        return_value=httpx.Response(
            200, json={"webSocketDebuggerUrl": "ws://localhost/outro"}
        )
    )
    with pytest.raises(pdf.PrintUnavailable) as exc:
        await pdf.render_pdf("A")
    assert (exc.value.reason, exc.value.stage) == ("invalid_endpoint", "discovery")


async def test_cancelamento_durante_consulta_libera_reserva():
    started = asyncio.Event()

    async def load():
        started.set()
        await asyncio.Future()

    task = asyncio.create_task(pdf.render_pdf(load))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert pdf._in_flight == 0
