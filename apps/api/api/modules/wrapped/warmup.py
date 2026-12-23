import logging
from collections.abc import Sequence
from functools import partial

from sigaa_client import ClassroomUnavailable
from sqlalchemy.exc import IntegrityError

from api.db.enums import ClassroomRole, ClassroomStatus
from api.db.models import OwnLink
from api.logger import event
from api.modules.classrooms.frequency import sync_frequency
from api.modules.classrooms.service import find_link, sync_members
from api.modules.wrapped.missing_members import mark_unavailable
from api.sync import Context
from api.sync.engine import Task, run_task

# Ano fixo da retrospectiva (semestres 2026.1 e 2026.2).
WRAPPED_YEAR = 2026

# Turmas que não chegaram a ser cursadas ficam fora da retrospectiva.
SKIPPED_STATUSES = {
    ClassroomStatus.TRANCADO,
    ClassroomStatus.DENIED,
    ClassroomStatus.PENDING_ENROLLMENT,
}


def wrapped_semesters(year: int = WRAPPED_YEAR) -> tuple[str, str]:
    return (f"{year}.1", f"{year}.2")


def counts_in_year(link: OwnLink, year: int = WRAPPED_YEAR) -> bool:
    return (
        link.row.role == ClassroomRole.ALUNO
        and link.row.classroom.semester in wrapped_semesters(year)
        and link.row.status not in SKIPPED_STATUSES
    )


def missing_tasks(link: OwnLink) -> list[Task[OwnLink]]:
    """O que a retrospectiva lê da turma e ainda não está no cache."""
    missing: list[Task[OwnLink]] = []
    if link.row.classroom.members_synced_at is None:
        missing.append(sync_members)
    if link.row.frequency_synced_at is None:
        missing.append(sync_frequency)
    return missing


def pending_links(
    links: Sequence[OwnLink], year: int
) -> list[tuple[OwnLink, list[Task[OwnLink]]]]:
    return [
        (link, tasks)
        for link in links
        if counts_in_year(link, year) and (tasks := missing_tasks(link))
    ]


async def sync_wrapped(ctx: Context[OwnLink]) -> None:
    """Um passo só por turma: a chave do job não muda enquanto o cache enche."""
    # Relido: outro passo do mesmo job pode ter acabado de gravar.
    link, _ = await ctx.sync.db.read(
        partial(find_link, ctx.sync.registration, str(ctx.target.row.classroom_id))
    )
    failure = None
    for task in missing_tasks(link or ctx.target):
        try:
            await run_task(task, ctx)
        except ClassroomUnavailable as error:
            if task is not sync_members:
                raise
            if ctx.sync.retry and ctx.sync.members_unavailable:
                await mark_unavailable(ctx.target.row.id)
            ctx.sync.members_unavailable = True
            # A frequência tem sua própria tela e ainda pode ser salva.
            failure = error
        except IntegrityError as error:
            event(
                "sync.task.discarded",
                level=logging.WARNING,
                task=task.__name__,
                error_type=type(error).__name__,
            )
    if failure:
        raise failure
