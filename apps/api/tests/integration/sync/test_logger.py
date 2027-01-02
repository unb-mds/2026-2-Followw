from api.db.main import Database, get_sessionmaker
from api.sync.engine import Job, Step
from api.sync.worker import TASKS, run_jobs

from .helpers import CREDENCIAIS


async def test_logs_separam_jobs_paralelos_e_preservam_ordem_das_tarefas(
    stub_sigaa, monkeypatch, eventos
):
    async def perfil(ctx):
        pass

    async def turmas(ctx):
        pass

    async def notas(ctx):
        pass

    for tarefa in (perfil, turmas, notas):
        monkeypatch.setitem(TASKS, tarefa.__name__, tarefa)
    conta = Job(credentials=CREDENCIAIS, steps=(Step.of(perfil), Step.of(turmas)))
    mencoes = Job(credentials=CREDENCIAIS, steps=(Step.of(notas),))
    await run_jobs(Database(get_sessionmaker()), (conta, mencoes))

    ids = {r["tasks"]: r["job_id"] for r in eventos("job.started")}
    assert ids.keys() == {"perfil,turmas", "notas"}
    assert len(set(ids.values())) == 2
    for nome, job_id in ids.items():
        passos = eventos("sync.task.completed", job_id=job_id)
        assert [r["task"] for r in passos] == nome.split(",")
        assert len(eventos("job.completed", job_id=job_id, tasks=nome)) == 1


async def test_logs_identificam_execucao_e_origem_das_duplicatas(
    stub_sigaa, redis, monkeypatch, eventos, caplog
):
    async def tarefa(ctx):
        pass

    monkeypatch.setitem(TASKS, tarefa.__name__, tarefa)
    job = Job(credentials=CREDENCIAIS, steps=(Step.of(tarefa),))
    db = Database(get_sessionmaker())
    await run_jobs(db, (job, job))
    await run_jobs(db, (job,))

    (inicio,) = eventos("job.started")
    for nome in ("sync.task.completed", "job.result", "job.completed"):
        (registro,) = eventos(nome)
        assert registro["job_id"] == inicio["job_id"]
        assert registro["tasks"] == "tarefa"

    duplicatas = eventos("job.duplicate")
    assert [r["deduplication_source"] for r in duplicatas] == ["local", "redis"]
    assert all(r["tasks"] == "tarefa" for r in duplicatas)
    assert len({r["job_id"] for r in [inicio, *duplicatas]}) == 3
    assert CREDENCIAIS.registration not in caplog.text
    assert CREDENCIAIS.password.get_secret_value() not in caplog.text
