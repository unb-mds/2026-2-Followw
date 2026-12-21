import asyncio
import json
from datetime import UTC, datetime, timedelta
from time import perf_counter
from uuid import uuid4

import httpx
import pytest
from sigaa_client import (
    AuthenticationFailed,
    ClassroomMember,
    ClassroomNotFound,
    SessionExpired,
    SigaaError,
    SigaaParseError,
)
from sqlalchemy import select, update

from api.db.models import Classroom, ClassroomParticipant, User
from api.modules.auth.account import sync_account
from api.modules.classrooms.service import (
    sync_members,
    sync_statistics,
    sync_teaching_plan,
)
from api.modules.me.transcript_sync import sync_transcript
from api.modules.wrapped.warmup import sync_wrapped
from api.sync.engine import Step

from .helpers import (
    COLEGA,
    CREDENCIAIS,
    LOGIN,
    PERFIL,
    TELAS,
    _envelhecer,
    _rodar,
    _telas,
)


def test_primeiro_login_sincroniza_tudo(client, conta, database):
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200

    with database() as session:
        user = session.scalar(select(User).where(User.registration == "251000000"))
        classrooms = list(session.scalars(select(Classroom)))
        assert user.profile_synced_at and user.classrooms_synced_at
        assert len(classrooms) == 2
        assert all(c.members_synced_at for c in classrooms)
        # Só a turma passada tem estatística sincronizada.
        assert [c.semester for c in classrooms if c.statistics_synced_at] == ["2025.2"]
        assert [c.semester for c in classrooms if c.statistics] == ["2025.2"]
        assert session.scalar(select(User).where(User.registration == "2"))
    lidas = conta.classrooms.list_classroom_members.await_args_list
    assert sorted(c.args for c in lidas) == [("AAA",), ("BBB",)]


def test_novo_login_so_revalida_o_que_venceu(client, conta, database):
    client.post("/auth/sigaa", json=LOGIN)
    _envelhecer(database, User.profile_synced_at, hours=11)
    _envelhecer(database, User.classrooms_synced_at, hours=73)
    _envelhecer(database, Classroom.members_synced_at, hours=49)

    client.post("/auth/sigaa", json=LOGIN)

    # Perfil em dia, turmas vencidas; detalhes só revalidam na turma atual.
    assert conta.profile.get_profile.await_count == 1
    assert conta.classrooms.list_classrooms.await_count == 2
    assert conta.classrooms.list_classroom_members.await_count == 3
    assert conta.classrooms.list_classroom_members.await_args.args == ("AAA",)


def test_segundo_aluno_aproveita_as_turmas_ja_sincronizadas(client, conta, database):
    client.post("/auth/sigaa", json=LOGIN)
    perfil = conta.profile.get_profile.return_value
    conta.profile.get_profile.return_value = perfil.model_copy(
        update={"registration": "251000001"}
    )

    client.post("/auth/sigaa", json={**LOGIN, "registration": "251000001"})

    assert conta.classrooms.list_classroom_members.await_count == 2
    assert conta.classrooms.get_classroom_statistics.await_count == 1
    with database() as session:
        assert len(list(session.scalars(select(Classroom)))) == 2
        # Dois vínculos de cada aluno e o colega nas duas turmas.
        assert len(list(session.scalars(select(ClassroomParticipant)))) == 6


@pytest.mark.parametrize(
    "erro",
    [
        SigaaParseError("layout mudou"),
        SessionExpired("contexto perdido"),
        httpx.ReadTimeout("SIGAA lento"),
    ],
)
def test_turma_com_falha_nao_impede_o_sync_das_outras(
    client, conta, database, fila, erro
):
    async def members(
        classroom_id: str, *, allow_missing_faculty=False
    ) -> list[ClassroomMember]:
        if classroom_id == "AAA":
            raise erro
        return [COLEGA]

    conta.classrooms.list_classroom_members.side_effect = members

    client.post("/auth/sigaa", json=LOGIN)

    with database() as session:
        synced = dict(
            session.execute(
                select(
                    ClassroomParticipant.front_end_id, Classroom.members_synced_at
                ).join(Classroom)
            ).all()
        )
    # A que falhou fica sem data: tentou de novo uma vez e o próximo sync refaz.
    assert synced["AAA"] is None
    assert synced["BBB"] is not None
    lidas = [c.args for c in conta.classrooms.list_classroom_members.await_args_list]
    assert sorted(lidas) == [("AAA",), ("AAA",), ("BBB",)]
    estatisticas = conta.classrooms.get_classroom_statistics.await_args_list
    assert [c.args for c in estatisticas] == [("BBB",)]


def test_login_sincroniza_cada_turma_em_um_job(client, conta, fila, id_da_turma, hoje):
    client.post("/auth/sigaa", json=LOGIN)

    conta_job, *turmas = fila.jobs
    # A turma do ano leva os participantes no passo do Wrapped.
    atual = (Step.of(sync_teaching_plan), Step.of(sync_wrapped))
    antiga = (Step.of(sync_members), Step.of(sync_statistics))
    assert (conta_job.classroom_id, conta_job.steps) == (
        None,
        (Step.of(sync_account), Step.of(sync_transcript)),
    )
    assert {job.classroom_id: job.steps for job in turmas} == {
        id_da_turma("AAA"): atual,
        id_da_turma("BBB"): antiga,
    }
    # O login do usuário e uma sessão para cada job, encerrada no fim dele.
    assert conta.authenticate.await_count == 4
    assert conta.logout.await_count == 3
    conta.classrooms.list_grades.assert_awaited_once_with()


def test_login_nao_espera_o_sync(client, conta):
    conta.profile.get_profile.side_effect = SigaaError("fora do ar")

    response = client.post("/auth/sigaa", json=LOGIN)

    assert response.status_code == 200


def test_login_agenda_o_sync_da_conta(client, stub_sigaa, fila):
    client.post("/auth/sigaa", json=LOGIN)

    job, *_ = fila.jobs
    assert (job.classroom_id, job.steps) == (
        None,
        (Step.of(sync_account), Step.of(sync_transcript)),
    )
    assert job.credentials == CREDENCIAIS


def test_login_responde_antes_de_rodar_o_job(client, stub_sigaa, monkeypatch):
    from api.sync import worker

    enviadas, vistas = [], []

    async def rodar(db, job):
        vistas.append([message["type"] for message in enviadas])
        return []

    monkeypatch.setattr(worker, "run_job", rodar)
    body = json.dumps(LOGIN).encode()
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/auth/sigaa",
        "raw_path": b"/auth/sigaa",
        "root_path": "",
        "query_string": b"",
        "headers": [
            (b"host", b"testserver"),
            (b"content-type", b"application/json"),
            (b"content-length", str(len(body)).encode()),
        ],
        "client": ("127.0.0.1", 50000),
        "server": ("testserver", 80),
    }

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        enviadas.append(message)

    client.portal.call(client.app, scope, receive, send)

    assert vistas == [["http.response.start", "http.response.body"]]
    assert enviadas[0]["status"] == 200


def test_job_loga_numa_sessao_propria_e_sai_no_fim(client, stub_sigaa, fila, database):
    _rodar(client, fila, PERFIL)

    assert stub_sigaa.created.call_args.kwargs["credentials"] == CREDENCIAIS
    assert stub_sigaa.created.call_args.kwargs["session_token"] is None
    stub_sigaa.authenticate.assert_awaited_once()
    stub_sigaa.logout.assert_awaited_once()
    stub_sigaa.aclose.assert_awaited_once()
    with database() as session:
        assert session.scalar(select(User.profile_synced_at)) is not None


def test_job_nao_usa_a_sessao_do_usuario(client, sigaa, fila, historico_valido):
    """O usuário segue logado com a sessão dele; a do job morre no fim do job."""
    response = client.post("/auth/sigaa", json=LOGIN)

    assert response.status_code == 200
    # O login do usuário e o do sync da conta, que já saiu.
    assert (sigaa.logins, sigaa.logouts) == (2, 1)
    assert sigaa.valid_tokens == {"app14~TOKEN1"}


def test_sessao_do_job_sai_mesmo_quando_a_tarefa_falha(client, stub_sigaa, fila):
    stub_sigaa.profile.get_profile.side_effect = SigaaError("fora do ar")

    _rodar(client, fila, PERFIL)

    assert stub_sigaa.logout.await_count == 2  # o job e a retentativa
    assert stub_sigaa.aclose.await_count == 2


def test_tarefa_que_falha_na_origem_tem_uma_unica_retentativa(
    client, turma, fila, database, caplog, id_da_turma
):
    turma.classrooms.list_classroom_members.side_effect = SigaaError("fora do ar")

    [retry] = _rodar(client, fila, _telas(id_da_turma("AAA")))

    # A outra tarefa da turma não espera pela que falhou.
    turma.classrooms.get_classroom_statistics.assert_awaited_once()
    assert (retry.classroom_id, retry.steps, retry.attempt) == (
        id_da_turma("AAA"),
        (Step.of(sync_members),),
        2,
    )
    # A retentativa também falhou e não gerou uma terceira.
    assert [
        call.kwargs["allow_missing_faculty"]
        for call in turma.classrooms.list_classroom_members.await_args_list
    ] == [False, True]
    with database() as session:
        classroom = session.scalar(select(Classroom))
        assert classroom.members_synced_at is None
        assert classroom.statistics_synced_at is not None

    logs = [json.loads(r.message) for r in caplog.records if r.name == "followw"]
    assert [r["attempt"] for r in logs if r["event"] == "sync.task.retry_pending"] == [
        1
    ]
    failures = [r for r in logs if r["event"] == "sync.task.failed"]
    assert [(r["task"], r["attempt"]) for r in failures] == [
        ("sync_members", 1),
        ("sync_members", 2),
    ]
    assert any(
        r["event"] == "sync.task.completed" and r["task"] == "sync_statistics"
        for r in logs
    )
    assert all(r["error_type"] == "SigaaError" for r in failures)


def test_retentativa_espera_antes_de_rodar(
    client, turma, fila, monkeypatch, id_da_turma
):
    monkeypatch.setattr("api.sync.worker.RETRY_DELAY", 0.2)
    turma.classrooms.list_classroom_members.side_effect = SigaaError("fora do ar")
    inicio = perf_counter()

    _rodar(client, fila, _telas(id_da_turma("AAA")))

    assert perf_counter() - inicio >= 0.2
    assert turma.classrooms.list_classroom_members.await_count == 2


@pytest.mark.parametrize(
    "erro", [SigaaError("CAS fora do ar"), httpx.ConnectError("fora do ar")]
)
def test_login_do_job_com_sigaa_fora_reagenda_todas_as_tarefas(
    client, turma, fila, erro, id_da_turma
):
    turma.authenticate.side_effect = erro

    retry = _rodar(client, fila, _telas(id_da_turma("AAA")))

    assert [(job.steps, job.attempt) for job in retry] == [(TELAS, 2)]
    turma.classrooms.list_classroom_members.assert_not_awaited()


def test_senha_recusada_no_job_descarta_sem_retentativa(
    client, turma, fila, id_da_turma, redis
):
    turma.authenticate.side_effect = AuthenticationFailed("senha trocada")

    assert _rodar(client, fila, _telas(id_da_turma("AAA"))) == []
    assert _rodar(client, fila, _telas(id_da_turma("AAA"))) == []
    turma.authenticate.assert_awaited_once()
    turma.classrooms.list_classroom_members.assert_not_awaited()


def test_tarefa_de_turma_que_sumiu_do_sigaa_e_descartada(
    client, turma, fila, id_da_turma
):
    turma.classrooms.list_classroom_members.side_effect = ClassroomNotFound("sumiu")

    assert _rodar(client, fila, _telas(id_da_turma("AAA"))) == []
    turma.classrooms.get_classroom_statistics.assert_awaited_once()


def test_job_de_turma_fora_da_lista_nao_busca_nada(client, turma, fila):
    _rodar(client, fila, _telas(str(uuid4())))

    turma.classrooms.list_classroom_members.assert_not_awaited()
    turma.logout.assert_awaited_once()


def test_requisicao_junta_as_tarefas_num_job_por_turma(
    client, turma, cookies, fila, database, id_da_turma
):
    """A lista vencida vai no job da conta; a tela da turma, no job da turma."""
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.get(f"/classrooms/{id_da_turma('AAA')}/members")
    vencido = datetime.now(UTC) - timedelta(days=30)
    with database() as session:
        session.execute(update(User).values(classrooms_synced_at=vencido))
        session.execute(update(Classroom).values(members_synced_at=vencido))
        session.commit()
    fila.jobs.clear()

    client.get(f"/classrooms/{id_da_turma('AAA')}/members")

    jobs = {job.classroom_id: job.steps for job in fila.jobs}
    assert jobs == {
        None: (Step(task="sync_classrooms"),),
        id_da_turma("AAA"): (Step.of(sync_members),),
    }


def test_login_nao_sincroniza_estatistica_de_turma_atual_nem_a_ja_salva(
    client, conta, database, fila
):
    client.post("/auth/sigaa", json=LOGIN)
    _envelhecer(database, User.classrooms_synced_at, hours=73)
    _envelhecer(database, Classroom.statistics_synced_at, hours=24 * 365)
    conta.classrooms.get_classroom_statistics.reset_mock()

    client.post("/auth/sigaa", json=LOGIN)

    conta.classrooms.get_classroom_statistics.assert_not_awaited()


def test_no_maximo_quatro_jobs_rodam_ao_mesmo_tempo(client, fila, monkeypatch):
    from api.sync import worker

    rodando, picos = 0, []

    async def rodar(db, job):
        nonlocal rodando
        rodando += 1
        picos.append(rodando)
        await asyncio.sleep(0.01)
        rodando -= 1
        return []

    monkeypatch.setattr(worker, "run_job", rodar)
    jobs = [_telas(str(uuid4())) for _ in range(6)]

    _rodar(client, fila, *jobs)

    assert len(picos) == 6
    assert max(picos) == 4


def test_job_que_quebra_nao_impede_os_outros(client, stub_sigaa, fila, monkeypatch):
    from api.sync import worker

    rodados = []

    async def rodar(db, job):
        if job.classroom_id == "quebra":
            raise RuntimeError("bug")
        rodados.append(job.classroom_id)
        return []

    monkeypatch.setattr(worker, "run_job", rodar)

    _rodar(client, fila, _telas("quebra"), _telas("segue"))

    assert rodados == ["segue"]
