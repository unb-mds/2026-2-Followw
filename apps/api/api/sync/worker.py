import asyncio
import logging
from functools import partial
from uuid import uuid4
from weakref import WeakKeyDictionary, WeakValueDictionary

from sigaa_client import (
    AuthenticationFailed,
    DocumentUnavailable,
    GradesUnavailable,
    lookup_key,
)
from sqlalchemy.exc import IntegrityError

from api.db.main import Database
from api.logger import event, find_error, log_parse_error, operation
from api.modules.auth.account import sync_account
from api.modules.classrooms.frequency import sync_frequency
from api.modules.classrooms.posts import (
    sync_calendar_posts,
    sync_dashboard_posts,
    sync_news_content,
    sync_posts,
)
from api.modules.classrooms.service import (
    find_link,
    sync_classrooms,
    sync_grades,
    sync_members,
    sync_statistics,
    sync_teaching_plan,
)
from api.modules.me.profile import sync_profile
from api.modules.me.transcript_sync import sync_transcript, sync_transcript_with_grades
from api.modules.wrapped.missing_members import pause_grades
from api.modules.wrapped.warmup import sync_wrapped
from api.sigaa import SigaaConnection
from api.sync import Sync
from api.sync.engine import (
    GONE_ERRORS,
    ORIGIN_ERRORS,
    Context,
    Job,
    Step,
    Task,
    run_task,
)
from api.sync.queue import claim, finish, run_reserved

TASKS: dict[str, Task] = {
    task.__name__: task
    for task in (
        sync_account,
        sync_profile,
        sync_transcript,
        sync_transcript_with_grades,
        sync_classrooms,
        sync_members,
        sync_statistics,
        sync_frequency,
        sync_teaching_plan,
        sync_grades,
        sync_posts,
        sync_dashboard_posts,
        sync_calendar_posts,
        sync_news_content,
        sync_wrapped,
    )
}
# A primeira tentativa e uma retentativa só com as tarefas que falharam.
MAX_ATTEMPTS = 2
# Espera da retentativa das tarefas que falharam.
RETRY_DELAY = 30
# Cada job loga numa sessão própria: o limite por matrícula poupa o CAS de rajadas.
_PARALLELISM = 4
_slots: WeakKeyDictionary[
    asyncio.AbstractEventLoop, WeakValueDictionary[str, asyncio.Semaphore]
] = WeakKeyDictionary()


def _user_slots(registration: str) -> asyncio.Semaphore:
    per_user = _slots.setdefault(asyncio.get_running_loop(), WeakValueDictionary())
    semaphore = per_user.get(registration)
    if semaphore is None:
        semaphore = asyncio.Semaphore(_PARALLELISM)
        per_user[registration] = semaphore
    return semaphore


def _job_fields(job: Job) -> dict[str, str | int]:
    return {
        "job_id": uuid4().hex,
        "tasks": ",".join(step.task for step in job.steps),
        "attempt": job.attempt,
        "step_count": len(job.steps),
    }


async def run_jobs(db: Database, jobs: tuple[Job, ...]) -> None:
    """Roda os jobs e os que eles gerarem, alguns ao mesmo tempo."""
    # A retentativa da conta pode reagendar só parte dos passos de uma turma.
    seen: dict[tuple[str, str | None, int], set[Step]] = {}

    async with asyncio.TaskGroup() as group:

        async def dispatch(job: Job) -> None:
            if job.attempt > 1:
                await asyncio.sleep(RETRY_DELAY)
            covered = seen.setdefault(
                (job.registration, job.classroom_id, job.attempt), set()
            )
            if covered.issuperset(job.steps):
                event("job.duplicate", deduplication_source="local", **_job_fields(job))
                return
            covered.update(job.steps)
            token = await claim(job)
            if token is None:
                event("job.duplicate", deduplication_source="redis", **_job_fields(job))
                return
            try:
                async with _user_slots(job.registration):
                    follow_ups = await run_job(db, job)
            except Exception:  # noqa: BLE001 — já logado em `job.failed`.
                return
            finally:
                await finish(job, token)
            for follow_up in follow_ups:
                group.create_task(dispatch(follow_up))

        for job in jobs:
            group.create_task(dispatch(job))


async def run_job(db: Database, job: Job) -> list[Job]:
    """Loga numa sessão própria, roda as tarefas, sai e devolve os próximos jobs."""
    with operation("job", **_job_fields(job)):
        sigaa = SigaaConnection(job.credentials)
        sync = Sync(db, sigaa, job=job)
        try:
            failed = await _run(job, sigaa, sync)
        finally:
            await sigaa.aclose(logout=True)

        jobs = sync.jobs(force=job.force)
        if failed and job.attempt < MAX_ATTEMPTS:
            jobs.append(
                job.model_copy(
                    update={
                        "steps": failed,
                        "attempt": job.attempt + 1,
                        "members_unavailable": sync.members_unavailable,
                    }
                )
            )
        event("job.result", failed_count=len(failed), job_count=len(jobs))
        return jobs


def _is_processing_lock(error: BaseException) -> bool:
    found = find_error(error, DocumentUnavailable)
    return found is not None and "processamento das matriculas" in lookup_key(
        str(found)
    )


async def _run(job: Job, sigaa: SigaaConnection, sync: Sync) -> tuple[Step, ...]:
    """Roda as tarefas e devolve as que falharam por culpa da origem."""
    try:
        client = await sigaa.client()
    except AuthenticationFailed:
        event("job.authentication_rejected")
        return ()
    except ORIGIN_ERRORS as error:
        log_parse_error(error)
        event("job.login_failed", level=logging.WARNING)
        return job.steps

    link = None
    if job.classroom_id is not None:
        link, _ = await sync.db.read(
            partial(find_link, job.registration, job.classroom_id)
        )
        # A turma pode ter saído da lista do usuário depois de agendada.
        if link is None:
            event("job.skipped")
            return ()

    failed = []
    for step in job.steps:
        try:
            task = TASKS[step.task]
            run = run_reserved if task in (sync_wrapped, sync_frequency) else run_task
            await run(task, Context(client, sync, step.target(link)))
        except AuthenticationFailed:
            event("job.authentication_rejected", task=step.task)
            return ()
        except (*GONE_ERRORS, GradesUnavailable, IntegrityError) as error:
            if isinstance(error, GradesUnavailable):
                await pause_grades(job.registration)
            # Sumiu do SIGAA, está bloqueado no processamento ou outro sync já gravou.
            event("sync.task.discarded", task=step.task)
        except ORIGIN_ERRORS as error:
            if _is_processing_lock(error):
                event("sync.task.discarded", task=step.task)
                continue
            log_parse_error(error)
            if job.attempt < MAX_ATTEMPTS:
                event("sync.task.retry_pending", level=logging.WARNING, task=step.task)
            failed.append(step)
    return tuple(failed)
