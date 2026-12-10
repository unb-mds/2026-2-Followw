import asyncio
import hmac
import logging
from typing import Annotated

from fastapi import BackgroundTasks, Depends

from api.core.config import settings
from api.crypto import derive_key
from api.db.main import Database, DatabaseDep
from api.logger import event
from api.redis import redis_client
from api.sync.engine import Job

# O mesmo job de novo nesse intervalo é descartado.
DEDUPLICATION_SECONDS = 600
# Trava curta enquanto o job está rodando, para `force` não duplicar execução ativa.
ACTIVE_SECONDS = 120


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


async def claim(job: Job) -> bool:
    """Reserva o job no Redis; sem Redis, todo job roda."""
    try:
        redis = redis_client()
        if redis is None:
            return True

        key = _job_key(job)
        active = f"{key}:active"
        async with asyncio.timeout(settings.redis_timeout_seconds):
            if job.force:
                if not await redis.set(active, "1", nx=True, ex=ACTIVE_SECONDS):
                    return False
                await redis.set(key, "1", ex=DEDUPLICATION_SECONDS)
                return True
            if not await redis.set(key, "1", nx=True, ex=DEDUPLICATION_SECONDS):
                return False
            return bool(await redis.set(active, "1", nx=True, ex=ACTIVE_SECONDS))
    except Exception as error:  # noqa: BLE001 — Redis é opcional.
        event(
            "queue.deduplication_unavailable",
            level=logging.WARNING,
            error_type=type(error).__name__,
        )
        return True


async def finish(job: Job) -> None:
    """Libera apenas a marca de execução ativa, preservando a deduplicação."""
    try:
        redis = redis_client()
        if redis is None:
            return
        async with asyncio.timeout(settings.redis_timeout_seconds):
            await redis.delete(f"{_job_key(job)}:active")
    except Exception:  # noqa: BLE001 — a trava ativa ainda expira pelo TTL.
        return
