from collections.abc import Sequence
from functools import partial

from api.db.enums import ClassroomStatus
from api.db.models import OwnLink
from api.modules.classrooms.frequency import sync_frequency
from api.modules.classrooms.posts import sync_posts
from api.modules.classrooms.service import find_link, sync_members
from api.sync import Context
from api.sync.engine import Task, run_task

# Turmas que não chegaram a ser cursadas ficam fora da retrospectiva.
SKIPPED_STATUSES = {
    ClassroomStatus.TRANCADO,
    ClassroomStatus.DENIED,
    ClassroomStatus.PENDING_ENROLLMENT,
}


def counts_in_year(link: OwnLink, year: int) -> bool:
    return (
        link.row.classroom.semester.startswith(f"{year}.")
        and link.row.status not in SKIPPED_STATUSES
    )


def missing_tasks(link: OwnLink) -> list[Task[OwnLink]]:
    """O que a retrospectiva lê da turma e ainda não está no cache."""
    missing: list[Task[OwnLink]] = []
    if link.row.classroom.members_synced_at is None:
        missing.append(sync_members)
    if link.row.frequency_synced_at is None:
        missing.append(sync_frequency)
    if link.row.classroom.posts_synced_at is None:
        missing.append(sync_posts)
    return missing


def pending_links(links: Sequence[OwnLink], year: int) -> list[OwnLink]:
    return [
        link for link in links if counts_in_year(link, year) and missing_tasks(link)
    ]


async def sync_wrapped(ctx: Context[OwnLink]) -> None:
    """Um passo só por turma: a chave do job não muda enquanto o cache enche."""
    # Relido: outro passo do mesmo job pode ter acabado de gravar.
    link, _ = await ctx.sync.db.read(
        partial(find_link, ctx.sync.registration, str(ctx.target.row.classroom_id))
    )
    for task in missing_tasks(link or ctx.target):
        await run_task(task, ctx)
