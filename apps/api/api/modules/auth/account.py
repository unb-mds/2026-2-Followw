import asyncio
from collections.abc import Awaitable
from functools import partial

from sigaa_client import Credentials
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness
from api.db.main import Database
from api.db.models import OwnLink, User
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    classrooms_freshness,
    grades_freshness,
    stale_classroom_tasks,
    sync_classrooms,
    sync_grades,
)
from api.modules.me.profile import profile_freshness, sync_profile
from api.modules.me.repository import UserRepository
from api.sigaa import SigaaConnection
from api.sync import Context
from api.sync.engine import Job, Step, Task, run_task
from api.sync.queue import JobQueue


async def start_account(
    connection: SigaaConnection, db: Database, queue: JobQueue
) -> None:
    """Confere a senha (logando, se não houver sessão) e agenda o sync do que venceu."""
    registration = connection.registration
    if connection.authenticated:
        stale = await _needs_sync(registration, db)
    else:
        _, stale = await _gather(connection.client(), _needs_sync(registration, db))
    await _register_and_enqueue(connection.credentials, stale, db, queue)


async def schedule_account_sync(
    credentials: Credentials, db: Database, queue: JobQueue
) -> None:
    stale = await _needs_sync(credentials.registration, db)
    await _register_and_enqueue(credentials, stale, db, queue)


async def _register_and_enqueue(
    credentials: Credentials, stale: bool, db: Database, queue: JobQueue
) -> None:
    """O registro só vale com a senha conferida; ele não mexe no que venceu."""
    await db.write(
        lambda session: UserRepository(session).register(credentials.registration)
    )
    if stale:
        job = Job(credentials=credentials, steps=(Step.of(sync_account),))
        await queue.enqueue(job)


async def _gather[A, B](first: Awaitable[A], second: Awaitable[B]) -> tuple[A, B]:
    """Como `gather`, mas a falha de uma cancela a outra e espera ela acabar."""
    tasks = asyncio.ensure_future(first), asyncio.ensure_future(second)
    try:
        return await asyncio.gather(*tasks)
    except BaseException:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        raise


async def _needs_sync(registration: str, db: Database) -> bool:
    user, links = await db.read(partial(_account, registration))
    return bool(
        _stale_account_tasks(user)
        or _stale_grades(user)
        or any(stale_classroom_tasks(l) for l in links)
    )


async def sync_account(ctx: Context[None]) -> None:
    """Perfil, turmas e menções na sessão principal; detalhes em jobs por turma."""
    account = partial(_account, ctx.sync.registration)
    user, _ = await ctx.sync.db.read(account)
    for task in _stale_account_tasks(user):
        await run_task(task, ctx)

    user, links = await ctx.sync.db.read(account)
    for link in sorted(links, key=lambda item: not item.row.current):
        for task in stale_classroom_tasks(link):
            ctx.sync.schedule(task, link)
    if _stale_grades(user):
        await run_task(sync_grades, ctx)


async def _account(
    registration: str, session: AsyncSession
) -> tuple[User | None, list[OwnLink]]:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return None, []
    return user, await ClassroomRepository(session).list_by_user_id(user.id)


def _stale_grades(user: User | None) -> bool:
    synced_at = user.grades_synced_at if user else None
    return grades_freshness(synced_at) is Freshness.STALE


def _stale_account_tasks(user: User | None) -> list[Task[None]]:
    """Perfil antes das turmas: as turmas penduram no usuário."""
    if user is None:
        return [sync_profile, sync_classrooms]
    stale: list[Task[None]] = []
    if profile_freshness(user.profile_synced_at) is Freshness.STALE:
        stale.append(sync_profile)
    if classrooms_freshness(user.classrooms_synced_at) is Freshness.STALE:
        stale.append(sync_classrooms)
    return stale
