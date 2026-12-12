import asyncio
from weakref import WeakKeyDictionary

import httpx
from sigaa_client import SigaaPool

_pools: WeakKeyDictionary[asyncio.AbstractEventLoop, SigaaPool] = WeakKeyDictionary()


def sigaa_transport() -> httpx.AsyncBaseTransport:
    loop = asyncio.get_running_loop()
    pool = _pools.get(loop)
    if pool is None:
        pool = _pools[loop] = SigaaPool()
    return pool.transport()


async def close_sigaa_transport() -> None:
    """Fecha as conexões do pool deste loop; o próximo client abre outro."""
    pool = _pools.pop(asyncio.get_running_loop(), None)
    if pool is not None:
        await pool.aclose()
