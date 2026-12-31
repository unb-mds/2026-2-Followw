import asyncio
from datetime import UTC, datetime
from unittest.mock import Mock

import httpx
import pytest
from sigaa_client import VacationEnrollmentReceipt
from sqlalchemy import select, update

from api.db.main import get_sessionmaker
from api.db.models import Classroom, ClassroomParticipant
from api.main import app
from api.modules.wrapped import missing_members
from api.sigaa import sigaa_session_lock
from api.sync import worker

from .helpers import ATUAL, CREDENCIAIS, FREQUENCIA, PASSADA


@pytest.mark.parametrize("retentativa", [False, True], ids=["job", "retentativa"])
async def test_mesma_sessao_avanca_durante_job_do_wrapped(
    retentativa, monkeypatch, cookies, conta, eventos, fila, async_database
):
    monkeypatch.setitem(
        app.dependency_overrides, get_sessionmaker, lambda: async_database
    )
    conta.classrooms.list_classrooms.return_value = [ATUAL]
    iniciou, liberar = asyncio.Event(), asyncio.Event()

    async def pausar(_):
        iniciou.set()
        await liberar.wait()
        return FREQUENCIA

    frequencia = conta.classrooms.get_classroom_frequency
    if retentativa:
        frequencia.side_effect = [httpx.ReadTimeout("SIGAA"), FREQUENCIA]
        monkeypatch.setattr(worker, "asyncio", Mock(wraps=asyncio, sleep=pausar))
    else:
        frequencia.side_effect = pausar

    recibo = conta.vacation_enrollments.get_vacation_enrollment_receipt
    recibo.return_value = VacationEnrollmentReceipt(semester="2026.4")

    async with (
        asyncio.timeout(15),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
        asyncio.TaskGroup() as grupo,
    ):
        client.cookies.update(cookies(access="mesma", refresh=CREDENCIAIS))
        progresso = grupo.create_task(client.get("/me/wrapped/progress"))
        await iniciou.wait()
        assert eventos(
            "request.completed", route="/me/wrapped/progress", status_code=200
        )
        assert not sigaa_session_lock("mesma").locked()
        consulta = await client.get("/me/enrollments/vacation")
        assert consulta.status_code == 200
        recibo.assert_awaited_once()
        liberar.set()

    assert progresso.result().status_code == 200
    assert not fila.erros
    assert frequencia.await_count == (2 if retentativa else 1)


@pytest.mark.parametrize("estatistica_pendente", [False, True])
@pytest.mark.parametrize("expira", [False, True])
async def test_progresso_e_renovacao_buscam_frequencia_uma_vez(
    estatistica_pendente,
    expira,
    monkeypatch,
    cookies,
    conta,
    redis,
    fila,
    database,
    async_database,
):
    monkeypatch.setitem(
        app.dependency_overrides, get_sessionmaker, lambda: async_database
    )
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    iniciou, liberar = asyncio.Event(), asyncio.Event()

    async def pausar(_):
        if not iniciou.is_set():
            iniciou.set()
            await liberar.wait()
        return FREQUENCIA

    frequencia = conta.classrooms.get_classroom_frequency
    frequencia.side_effect = pausar
    async with (
        asyncio.timeout(15),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
            cookies=cookies(access="mesma", refresh=CREDENCIAIS),
        ) as client,
        asyncio.TaskGroup() as grupo,
    ):
        assert (await client.get("/classrooms?semester=all")).status_code == 200
        with database.begin() as session:
            if not estatistica_pendente:
                session.execute(
                    update(Classroom).values(statistics_synced_at=datetime.now(UTC))
                )
            vinculo = session.scalar(select(ClassroomParticipant.id))
        await missing_members.mark_unavailable(vinculo)
        progresso = grupo.create_task(client.get("/me/wrapped/progress"))
        await iniciou.wait()
        if expira:
            monkeypatch.setattr(missing_members, "monotonic", lambda: float("inf"))
            redis.dados.expire(missing_members._key(vinculo), 0)
        assert (await client.post("/auth/sigaa/refresh")).status_code == 204
        liberar.set()

    assert progresso.result().status_code == 200
    assert not fila.erros
    assert conta.classrooms.list_classroom_members.await_count == int(expira)
    assert conta.classrooms.get_classroom_statistics.await_count == int(
        estatistica_pendente
    )
    frequencia.assert_awaited_once_with(PASSADA.id)
