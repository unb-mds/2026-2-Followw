from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends

from api.cache import CacheControl, CacheControlDep
from api.db.main import Database, DatabaseDep
from api.sigaa import OptionalSigaaConnectionDep, SigaaConnection, SigaaConnectionDep
from api.sync.engine import Cached, Context, Item, Sync
from api.sync.queue import JobQueue, JobQueueDep

__all__ = ["Cached", "Context", "Item", "OptionalSyncDep", "Sync", "SyncDep"]


@asynccontextmanager
async def _sync_lifecycle(
    db: Database,
    sigaa: SigaaConnection,
    cache: CacheControl,
    queue: JobQueue,
) -> AsyncGenerator[Sync]:
    sync = Sync(db, sigaa, cache)
    try:
        yield sync
    finally:
        # Os jobs rodam depois da resposta, numa sessão própria do SIGAA.
        sigaa.release_navigation()
    await queue.enqueue(*sync.jobs())


async def get_optional_sync(
    db: DatabaseDep,
    sigaa: OptionalSigaaConnectionDep,
    cache: CacheControlDep,
    queue: JobQueueDep,
) -> AsyncGenerator[Sync | None]:
    """O `Sync` de quem está logado; `None` para visitantes."""
    if sigaa is None:
        yield None
        return
    async with _sync_lifecycle(db, sigaa, cache, queue) as sync:
        yield sync


OptionalSyncDep = Annotated[Sync | None, Depends(get_optional_sync, scope="function")]


async def get_sync(
    db: DatabaseDep,
    sigaa: SigaaConnectionDep,
    cache: CacheControlDep,
    queue: JobQueueDep,
) -> AsyncGenerator[Sync]:
    async with _sync_lifecycle(db, sigaa, cache, queue) as sync:
        yield sync


SyncDep = Annotated[Sync, Depends(get_sync, scope="function")]
