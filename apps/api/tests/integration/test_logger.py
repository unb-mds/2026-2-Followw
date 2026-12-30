import asyncio
import io
import json
import logging

import httpx
import pytest
from fastapi import APIRouter, BackgroundTasks, FastAPI
from fastapi.testclient import TestClient
from sigaa_client import SigaaParseError

from api.errors import EXCEPTION_HANDLERS
from api.logger import RequestLoggingMiddleware, event, log_result, operation
from api.sigaa import sigaa_session_lock


def test_evento_sai_uma_vez_quando_o_runtime_tem_handler_na_raiz(monkeypatch):
    output = io.StringIO()
    logger = logging.getLogger("followw")
    handler = logging.StreamHandler(output)
    handler.setFormatter(logging.Formatter("%(message)s"))
    monkeypatch.setattr(logger, "handlers", [handler])
    monkeypatch.setattr(
        logging.getLogger(), "handlers", [logging.StreamHandler(output)]
    )

    event("request.completed", status_code=200)

    lines = output.getvalue().splitlines()
    assert len(lines) == 1
    assert json.loads(lines[0])["event"] == "request.completed"


def records(caplog):
    return [json.loads(r.message) for r in caplog.records if r.name == "followw"]


def test_diagnostico_so_aparece_no_fim_da_operacao_correta(caplog):
    with operation("job"):
        with operation("sync.task", task="sync_grades"):
            log_result(grade_conflicts=1)
            event("transcript.unknown_subjects", skipped_count=1)
        with operation("sync.task", task="sync_transcript"):
            pass

    logs = records(caplog)
    assert [r["event"] for r in logs if "grade_conflicts" in r] == [
        "sync.task.completed"
    ]
    assert next(r for r in logs if "grade_conflicts" in r)["task"] == "sync_grades"


def test_login_registra_tarefas_aninhadas_sem_segredos(client, sigaa, caplog):
    response = client.post(
        "/auth/sigaa?token=query-secret",
        json={"registration": "251000000", "password": "senha123"},
        headers={
            "Cookie": "secret-cookie=value-secret",
            "Authorization": "Bearer secret",
        },
    )
    assert response.status_code == 200
    logs = records(caplog)
    tasks = [r for r in logs if r["event"] == "sync.task.completed"]
    assert {r["task"] for r in tasks} >= {
        "sync_account",
        "sync_profile",
        "sync_classrooms",
    }
    assert all(r["duration_ms"] >= 0 for r in tasks)
    assert len({r["request_id"] for r in tasks}) == 1
    assert any(r["event"] == "sigaa.connect.completed" for r in logs)
    assert any(r["event"] == "job.completed" for r in logs)
    output = caplog.text
    for secret in (
        "senha123",
        "251000000",
        "query-secret",
        "value-secret",
        "Bearer secret",
        "app14~TOKEN1",
        *response.cookies.values(),
    ):
        assert secret not in output


def test_conexao_com_falha_registra_so_o_tipo_da_excecao(client, stub_sigaa, caplog):
    stub_sigaa.authenticate.side_effect = httpx.ConnectError("Cookie: secret-error")
    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )
    assert response.status_code == 502
    assert any(r.get("error_type") == "ConnectError" for r in records(caplog))
    assert "secret-error" not in caplog.text
    assert all(r.exc_info is None for r in caplog.records if r.name == "followw")


@pytest.mark.parametrize(
    "erro, caminho, esperado",
    [
        (httpx.ReadTimeout, "/sigaa/logar.do?dispatch=logOff", "/sigaa/logar.do"),
        (
            httpx.RemoteProtocolError,
            "/sigaa/ava/participantes.jsf;jsessionid=secret",
            "/sigaa/ava/participantes.jsf",
        ),
        (httpx.ReadTimeout, "/arquivo/secret", None),
    ],
)
def test_falha_de_transporte_registra_so_caminhos_permitidos(
    erro, caminho, esperado, eventos, caplog
):
    request = httpx.Request("GET", f"https://sigaa.unb.br{caminho}")
    with pytest.raises(erro), operation("sigaa.connect"):
        raise erro("secret", request=request)
    (log,) = eventos("sigaa.connect.failed")
    assert log["origin_method"] == "GET"
    assert log.get("origin_path") == esperado
    assert "origin_status_code" not in log
    assert "secret" not in caplog.text
    assert "dispatch" not in caplog.text


@pytest.mark.parametrize(
    "status, caminho, esperado",
    [
        (503, "/sso-server/login;jsessionid=secret-id", "/sso-server/login"),
        (429, "/sigaa/verPortalDiscente.do", "/sigaa/verPortalDiscente.do"),
        (403, "/arquivo/secret-id", None),
    ],
)
def test_status_da_origem_fica_separado_do_502_sem_expor_url(
    client, stub_sigaa, caplog, status, caminho, esperado
):
    request = httpx.Request(
        "POST", f"https://sigaa.unb.br{caminho}?ticket=secret-ticket"
    )
    with pytest.raises(httpx.HTTPStatusError) as exc:
        httpx.Response(status, request=request, text="secret-body").raise_for_status()
    stub_sigaa.authenticate.side_effect = exc.value

    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )

    assert response.status_code == 502
    logs = records(caplog)
    failures = [
        r for r in logs if r["event"] in ("sigaa.connect.failed", "origin.failed")
    ]
    assert len(failures) == 2
    for log in failures:
        assert log["origin_status_code"] == status
        assert log["origin_method"] == "POST"
        assert log.get("origin_path") == esperado
    assert (
        next(r for r in logs if r["event"] == "request.completed")["status_code"] == 502
    )
    assert "secret-" not in caplog.text


def test_erro_de_requisicao_e_rota_desconhecida_nao_registram_a_entrada(caplog):
    app = FastAPI()
    app.add_middleware(RequestLoggingMiddleware)

    @app.get("/fail")
    async def fail():
        raise ValueError("secret-error")

    with TestClient(app, raise_server_exceptions=False) as client:
        assert client.get("/fail").status_code == 500
        assert client.get("/secret-path?cookie=secret-query").status_code == 404
    logs = records(caplog)
    completed = [r for r in logs if r["event"] == "request.completed"]
    assert [r["status_code"] for r in completed] == [500, 404]
    assert completed[1]["route"] is None
    assert completed[0]["request_id"] != completed[1]["request_id"]
    failure = next(r for r in logs if r["event"] == "request.failed")
    assert failure["error_file"] == "test_logger.py"
    assert failure["error_function"] == "fail"
    assert isinstance(failure["error_line"], int)
    assert "secret-" not in caplog.text


def test_rota_incluida_registra_o_template_sem_parametros_do_path(caplog):
    app = FastAPI()
    router = APIRouter()

    @router.get("/{item}")
    async def get_item(item: str):
        return {}

    app.include_router(router, prefix="/items")
    app.add_middleware(RequestLoggingMiddleware)
    with TestClient(app) as client:
        assert client.get("/items/secret-value").status_code == 200
    assert records(caplog)[-1]["route"] == "/items/{item}"
    assert "secret-value" not in caplog.text


async def test_contexto_da_operacao_e_isolado_e_filtra_objetos(caplog):
    async def run(task):
        with operation("sync.task", task=task, cookies={"session": "secret"}):
            await asyncio.sleep(0)
            event("inside", credentials="secret", job={"password": "secret"})

    await asyncio.gather(run("profile"), run("statistics"))
    event("outside")
    logs = records(caplog)
    assert [r["task"] for r in logs if r["event"] == "inside"] == [
        "profile",
        "statistics",
    ]
    assert "task" not in logs[-1]
    assert "secret" not in caplog.text


def test_cancelamento_e_registrado_e_o_contexto_restaurado(caplog):
    with pytest.raises(asyncio.CancelledError), operation("sync.task", task="profile"):
        raise asyncio.CancelledError("secret")
    event("outside")
    logs = records(caplog)
    assert logs[-2]["error_type"] == "CancelledError"
    assert "task" not in logs[-1]
    assert "secret" not in caplog.text


def test_requisicao_conclui_antes_das_background_tasks(monkeypatch, caplog):
    relogio = 10.0
    monkeypatch.setattr("api.logger.perf_counter", lambda: relogio)
    app = FastAPI()
    app.add_middleware(RequestLoggingMiddleware)

    def tarefa_lenta():
        nonlocal relogio
        relogio += 60.0
        event("tarefa.completed")

    @app.get("/fast")
    async def fast(background: BackgroundTasks):
        background.add_task(tarefa_lenta)
        return {}

    with TestClient(app) as client:
        assert client.get("/fast").status_code == 200

    logs = records(caplog)
    assert [r["event"] for r in logs] == [
        "request.started",
        "request.completed",
        "tarefa.completed",
    ]
    assert logs[1]["duration_ms"] == 0.0
    assert logs[1]["route"] == "/fast"
    assert logs[2]["request_id"] == logs[1]["request_id"]


async def test_lock_separa_espera_da_ocupacao_sem_registrar_token(
    monkeypatch, eventos, caplog
):
    relogio = 0.0
    monkeypatch.setattr("api.sigaa.perf_counter", lambda: relogio)
    lock = sigaa_session_lock("token-secreto")
    async with lock:
        relogio = 1.0
        pendente = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        relogio = 1.5
    await pendente
    relogio = 1.75
    lock.release()
    primeiro, segundo = eventos("sigaa.lock.released")
    assert primeiro["lock_wait_ms"] == 0
    assert primeiro["lock_held_ms"] == 1500
    assert segundo["lock_wait_ms"] == 500
    assert segundo["lock_held_ms"] == 250
    assert "token-secreto" not in caplog.text


async def test_cancelamento_na_fila_registra_so_a_espera(eventos):
    lock = sigaa_session_lock("ocupada")
    async with lock:
        pendente = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        pendente.cancel()
        with pytest.raises(asyncio.CancelledError):
            await pendente
        assert lock.locked()
    (log,) = eventos("sigaa.lock.cancelled")
    assert log["lock_wait_ms"] >= 0
    assert "lock_held_ms" not in log


def test_sigaa_parse_error_emite_evento_dedicado_uma_vez_entre_task_e_handler(caplog):
    app = FastAPI()
    app.add_middleware(RequestLoggingMiddleware)
    for exc_type, handler in EXCEPTION_HANDLERS.items():
        app.add_exception_handler(exc_type, handler)

    def scraper_quebrado():
        raise SigaaParseError(
            "Tabela de notas não encontrada",
            html=(
                '<form action="/sigaa/notas.jsf;jsessionid=APP~SESSAO">'
                '<input type="hidden" name="javax.faces.ViewState" value="VS-SECRETO"/>'
                "<table><tr><td>layout novo</td></tr></table></form>"
            ),
            method="POST",
            url="https://sigaa.unb.br/sigaa/notas.jsf;jsessionid=APP~SESSAO?aba=1&token=TOK",
            status_code=200,
        )

    @app.get("/grades")
    async def grades():
        with operation("sync.task", task="sync_grades"):
            scraper_quebrado()

    with TestClient(app) as client:
        response = client.get("/grades")

    assert response.status_code == 502
    logs = records(caplog)
    parse_events = [r for r in logs if r["event"] == "sigaa.parse_failed"]
    assert len(parse_events) == 1
    entry = parse_events[0]
    assert entry["level"] == "ERROR"
    assert entry["task"] == "sync_grades"
    assert entry["error_function"] == "scraper_quebrado"
    assert entry["error_message"] == "Tabela de notas não encontrada"
    assert "scraper_quebrado" in entry["error_traceback"]
    assert entry["sigaa_method"] == "POST"
    assert entry["sigaa_status_code"] == 200
    assert (
        entry["sigaa_url"]
        == "https://sigaa.unb.br/sigaa/notas.jsf;jsessionid=[REDACTED]?aba=1&token=[REDACTED]"
    )
    assert "layout novo" in entry["sigaa_html"]
    assert "VS-SECRETO" not in caplog.text
    assert "APP~SESSAO" not in caplog.text
    assert "token=TOK" not in caplog.text

    # Os eventos operacionais continuam leves, sem HTML nem traceback.
    for name in ("sync.task.failed", "origin.failed"):
        op_event = next(r for r in logs if r["event"] == name)
        assert "sigaa_html" not in op_event
        assert "error_traceback" not in op_event
        assert "error_message" not in op_event
