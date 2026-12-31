import asyncio
from functools import partial

from sigaa_client import Credentials
from sqlalchemy.ext.asyncio import AsyncSession

from api.cache import Freshness
from api.db.main import Database
from api.db.models import OwnLink, User
from api.modules.announcements.service import welcome
from api.modules.classrooms.repository import ClassroomRepository
from api.modules.classrooms.service import (
    classrooms_freshness,
    grades_freshness,
    stale_classroom_tasks,
    sync_classrooms,
    sync_grades,
    sync_members,
)
from api.modules.me.profile import profile_freshness, sync_profile
from api.modules.me.repository import UserRepository
from api.modules.me.transcript_sync import stale_transcript, sync_transcript
from api.modules.wrapped.missing_members import unavailable_members
from api.modules.wrapped.warmup import counts_in_year, warmup_plan
from api.sigaa import SigaaConnection
from api.sync import Context
from api.sync.engine import Job, Step, Task, run_task
from api.sync.queue import JobQueue


async def start_account(
    connection: SigaaConnection, db: Database, queue: JobQueue
) -> None:
    """Confere a senha (logando, se não houver sessão) e agenda o sync do que venceu."""
    if connection.authenticated:
        await schedule_account_sync(connection.credentials, db, queue)
        return

    try:
        async with asyncio.TaskGroup() as tasks:
            steps = tasks.create_task(_account_steps(connection.registration, db))
            await connection.client()
    except ExceptionGroup as group:
        raise group.exceptions[0] from None
    account_steps = steps.result()
    if await db.write(partial(_forget_other_link, connection.credentials)):
        account_steps = await _account_steps(connection.registration, db)
    await _register_and_enqueue(connection.credentials, account_steps, db, queue)


async def _forget_other_link(credentials: Credentials, session: AsyncSession) -> bool:
    """Entrando por outro vínculo, o cache da conta vence na hora."""
    link = credentials.link
    # só a matrícula identifica o vínculo do cache; o número da linha, não
    if link is None or len(link) != 9:
        return False
    user = await UserRepository(session).get_by_registration(credentials.registration)
    if user is None or user.profile_synced_at is None or user.registration == link:
        return False
    user.profile_synced_at = user.classrooms_synced_at = None
    user.grades_synced_at = user.dashboard_synced_at = None
    user.transcript_synced_at = None
    return True


async def schedule_account_sync(
    credentials: Credentials, db: Database, queue: JobQueue
) -> None:
    steps = await _account_steps(credentials.registration, db)
    await _register_and_enqueue(credentials, steps, db, queue)


async def _register_and_enqueue(
    credentials: Credentials, steps: tuple[Step, ...], db: Database, queue: JobQueue
) -> None:
    """O registro só vale com a senha conferida; ele não mexe no que venceu."""
    new_user_id = await db.write(
        lambda session: UserRepository(session).register(credentials.registration)
    )
    if new_user_id is not None:
        await welcome(new_user_id)
    if steps:
        job = Job(credentials=credentials, steps=steps)
        await queue.enqueue(job)


async def _account_steps(registration: str, db: Database) -> tuple[Step, ...]:
    user, links = await db.read(partial(_account, registration))
    account_tasks = _stale_account_tasks(user)
    steps = []
    if account_tasks or _stale_grades(user) or await _classroom_tasks(links):
        steps.append(Step.of(sync_account))
    if sync_profile in account_tasks or stale_transcript(user):
        steps.append(Step.of(sync_transcript))
    return tuple(steps)


async def sync_account(ctx: Context[None]) -> None:
    """Perfil, turmas e menções na sessão principal; detalhes em jobs por turma."""
    registration = ctx.sync.registration
    user = await ctx.sync.db.read(
        lambda session: UserRepository(session).get_by_registration(registration)
    )
    for task in _stale_account_tasks(user):
        await run_task(task, ctx)

    user, links = await ctx.sync.db.read(partial(_account, registration))
    for task, link in await _classroom_tasks(links):
        ctx.sync.schedule(task, link)
    if _stale_grades(user):
        await run_task(sync_grades, ctx)


async def _account(
    registration: str, session: AsyncSession
) -> tuple[User | None, list[OwnLink]]:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return None, []
    return user, await ClassroomRepository(session).list_by_user_id(
        user.id, with_statistics=True
    )


async def _classroom_tasks(
    links: list[OwnLink],
) -> list[tuple[Task[OwnLink], OwnLink]]:
    unavailable = await unavailable_members(
        [link for link in links if counts_in_year(link)]
    )
    tasks = []
    for link in sorted(links, key=lambda item: not item.row.current):
        paused = link.row.classroom_id in unavailable
        # A retrospectiva do ano abre do cache; o que ela cobre não roda duas vezes.
        covered, warmup = (
            warmup_plan(link, members_paused=paused)
            if counts_in_year(link)
            else ([], None)
        )
        for task in stale_classroom_tasks(link):
            if paused and task is sync_members:
                continue
            if task not in covered:
                tasks.append((task, link))
        if warmup:
            tasks.append((warmup, link))
    return tasks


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
