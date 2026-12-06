import asyncio
import gc
from collections import Counter
from uuid import uuid4

from pydantic import SecretStr
from sigaa_client import Credentials

from api.sync import worker
from api.sync.engine import Job, Step


def _job(registration: str) -> Job:
    return Job(
        credentials=Credentials(
            registration=registration, password=SecretStr("senha123")
        ),
        classroom_id=str(uuid4()),
        steps=(Step(task="sync_members"),),
    )


async def test_limite_de_quatro_jobs_e_compartilhado_entre_requisicoes_do_mesmo_usuario(
    monkeypatch,
):
    rodando: Counter[str] = Counter()
    picos_usuario: list[int] = []
    picos_total: list[int] = []
    barreira = asyncio.Event()

    async def rodar(db, job):
        rodando[job.registration] += 1
        picos_total.append(sum(rodando.values()))
        if job.registration == "251000000":
            picos_usuario.append(rodando["251000000"])
        if sum(rodando.values()) >= 6:
            barreira.set()
        await asyncio.wait_for(barreira.wait(), timeout=1)
        await asyncio.sleep(0.01)
        rodando[job.registration] -= 1
        return []

    monkeypatch.setattr(worker, "run_job", rodar)

    await asyncio.gather(
        worker.run_jobs(None, tuple(_job("251000000") for _ in range(4))),
        worker.run_jobs(None, tuple(_job("251000000") for _ in range(4))),
        worker.run_jobs(None, tuple(_job("251000001") for _ in range(2))),
    )

    assert len(picos_usuario) == 8
    assert max(picos_usuario) == 4
    assert max(picos_total) == 6
    gc.collect()
    assert dict(worker._slots.get(asyncio.get_running_loop(), {})) == {}
