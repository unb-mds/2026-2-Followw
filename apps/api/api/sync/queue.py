import asyncio
import hmac
import logging
from typing import Annotated
from uuid import uuid4

from fastapi import BackgroundTasks, Depends

from api.core.config import settings
from api.crypto import derive_key
from api.db.main import Database, DatabaseDep
from api.logger import event
from api.redis import redis_client
from api.sync.engine import Context, Job, Step, Task, run_task

# O mesmo job de novo nesse intervalo é descartado.
DEDUPLICATION_SECONDS = 30
# Trava curta enquanto o job está rodando, para `force` não duplicar execução ativa.
ACTIVE_SECONDS = 30


class JobQueue:
    """Roda os jobs no próprio processo, depois que a resposta sai."""

    def __init__(self, background: BackgroundTasks, db: Database) -> None:
        self._background = background
        self._db = db

    async def enqueue(self, *jobs: Job) -> None:
        if jobs:
            self._background.add_task(_run, self._db, jobs)


def get_job_queue(background: BackgroundTasks, db: DatabaseDep) -> JobQueue:
    return JobQueue(background, db)


JobQueueDep = Annotated[JobQueue, Depends(get_job_queue)]


async def _run(db: Database, jobs: tuple[Job, ...]) -> None:
    # Import tardio: o worker importa as tarefas, que dependem desta fila.
    from api.sync.worker import run_jobs

    await run_jobs(db, jobs)


def _job_key(job: Job) -> str:
    digest = hmac.digest(derive_key("followw:jobs"), job.key.encode(), "sha256")
    return f"followw:{settings.environment}:job:{digest.hex()}"


def _keys(job: Job) -> tuple[str, str]:
    key = _job_key(job)
    # Apenas a frequência compartilha a trava ativa entre tentativas.
    if (
        job.attempt > 1
        and len(job.steps) == 1
        and job.steps[0].task == "sync_frequency"
    ):
        first = job.model_copy(update={"attempt": 1})
        return key, f"{_job_key(first)}:active"
    return key, f"{key}:active"


async def run_reserved(task: Task, ctx: Context) -> None:
    """Um passo agrupado ou aninhado disputa a mesma reserva do job avulso."""
    job = ctx.sync.job
    assert job is not None
    steps = (Step.of(task),)
    if job.steps == steps:
        return await run_task(task, ctx)
    standalone = job.model_copy(update={"steps": steps})
    token = await claim(standalone)
    if token is None:
        return
    try:
        await run_task(task, ctx)
    finally:
        await finish(standalone, token)


async def _release(redis, target: str, token: bytes) -> None:
    try:
        async with (
            asyncio.timeout(settings.redis_timeout_seconds),
            redis.pipeline() as pipe,
        ):
            await pipe.watch(target)
            if await pipe.get(target) == token:
                pipe.multi()
                pipe.delete(target)
                await pipe.execute()
    except Exception:  # noqa: BLE001 — a chave ainda expira pelo TTL.
        return


async def claim(job: Job) -> bytes | None:
    """Devolve o token da reserva, vazio sem Redis ou None se o job é duplicado."""
    token = b""
    try:
        redis = redis_client()
        if redis is None:
            return b""

        key, active = _keys(job)
        token = uuid4().bytes
        async with asyncio.timeout(settings.redis_timeout_seconds):
            if not job.force and not await redis.set(
                key, token, nx=True, ex=DEDUPLICATION_SECONDS
            ):
                return None
            acquired = await redis.set(active, token, nx=True, ex=ACTIVE_SECONDS)
            if acquired and job.force:
                await redis.set(key, token, ex=DEDUPLICATION_SECONDS)
    except Exception as error:  # noqa: BLE001 — Redis é opcional.
        event(
            "queue.deduplication_unavailable",
            level=logging.WARNING,
            error_type=type(error).__name__,
        )
        return token
    if not acquired:
        if not job.force:
            await _release(redis, key, token)
        return None
    return token


async def finish(job: Job, token: bytes) -> None:
    """Libera apenas a marca de execução ativa, preservando a deduplicação."""
    if not token:
        return
    try:
        redis = redis_client()
    except Exception:  # noqa: BLE001 — a trava ativa ainda expira pelo TTL.
        return
    if redis is None:
        return
    _, active = _keys(job)
    await _release(redis, active, token)
