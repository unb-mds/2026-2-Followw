from collections import Counter
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sigaa_client import ClassroomUnavailable, SigaaParseError
from sqlalchemy import select, update

from api.db.main import Database
from api.db.models import Badge, Classroom, ClassroomParticipant, OwnLink
from api.modules.classrooms.service import sync_statistics
from api.modules.wrapped import missing_members
from api.modules.wrapped.warmup import sync_wrapped
from api.sync.engine import Job, Step
from api.sync.worker import run_job

from .helpers import ANTIGA, CREDENCIAIS, LOGIN, PASSADA, participantes

PROGRESS = "/me/wrapped/progress"
CACHED = {"Cache-Control": "only-if-cached"}


def test_login_e_renovacao_nao_reagendam_participantes_antes_de_cinco_minutos(
    client, conta, fila, monkeypatch
):
    agora = 0
    monkeypatch.setattr(missing_members, "monotonic", lambda: agora)
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    membros = conta.classrooms.list_classroom_members
    membros.side_effect = ClassroomUnavailable("Erro interno")
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    assert membros.await_count == 2
    membros.side_effect = participantes
    fila.jobs.clear()

    agora = 299
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    assert client.post("/auth/sigaa/refresh").status_code == 204
    assert membros.await_count == 2
    assert all(
        step.task == "sync_transcript" for job in fila.jobs for step in job.steps
    )

    agora = 300
    assert client.post("/auth/sigaa/refresh").status_code == 204
    assert membros.await_count == 3
    assert client.get(PROGRESS).json()["synced"] == 1


@pytest.mark.parametrize("origem", ["renovacao", "progresso", "job_pendente"])
def test_pausa_preserva_busca_de_frequencia(
    origem, logado, conta, fila, database, async_database
):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    conta.classrooms.list_classroom_members.side_effect = ClassroomUnavailable(
        "Erro interno"
    )
    assert logado.get(PROGRESS).status_code == 200
    pendente = next(job for job in fila.jobs if job.classroom_id and job.attempt == 1)
    with database.begin() as session:
        session.execute(update(ClassroomParticipant).values(frequency_synced_at=None))
    conta.reset()
    fila.jobs.clear()

    if origem == "renovacao":
        assert logado.post("/auth/sigaa/refresh").status_code == 204
        conta.classrooms.get_classroom_statistics.assert_awaited_once()
    elif origem == "progresso":
        assert logado.get(PROGRESS).status_code == 200
    else:
        assert logado.portal.call(run_job, Database(async_database), pendente) == []

    conta.classrooms.list_classroom_members.assert_not_awaited()
    conta.classrooms.get_classroom_frequency.assert_awaited_once_with(PASSADA.id)
    assert all(step.task != "sync_members" for job in fila.jobs for step in job.steps)


def test_frequencia_durante_pausa_nao_bloqueia_participantes_ao_expirar(
    logado, conta, redis, database
):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    assert logado.get("/classrooms?semester=all").status_code == 200
    with database() as session:
        vinculo = session.scalar(select(ClassroomParticipant.id))
    pausa = missing_members._key(vinculo)
    redis.dados.set(pausa, "1", ex=300)
    assert logado.get(PROGRESS).status_code == 200
    conta.classrooms.list_classroom_members.assert_not_awaited()
    conta.classrooms.get_classroom_frequency.assert_awaited_once_with(PASSADA.id)

    redis.dados.expire(pausa, 0)
    assert logado.get(PROGRESS).status_code == 200
    conta.classrooms.list_classroom_members.assert_awaited_once()
    conta.classrooms.get_classroom_frequency.assert_awaited_once()
    assert logado.get("/me/wrapped", headers=CACHED).status_code == 200


def test_pausa_confirmada_nao_depende_de_segunda_leitura_do_redis(
    logado, conta, monkeypatch
):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    redis = AsyncMock()
    redis.mget.side_effect = [[b"1", None], TimeoutError()]
    monkeypatch.setattr(missing_members, "redis_client", lambda: redis)

    assert logado.get(PROGRESS).status_code == 200
    conta.classrooms.list_classroom_members.assert_not_awaited()
    conta.classrooms.get_classroom_frequency.assert_awaited_once_with(PASSADA.id)
    redis.mget.assert_awaited_once()


@pytest.mark.parametrize("novo_id", ["ATUALIZADO", None])
def test_wrapped_respeita_troca_ou_remocao_da_turma_durante_o_job(
    logado, conta, database, async_database, id_da_turma, novo_id
):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    assert logado.get("/classrooms?semester=all").status_code == 200

    def mudar_vinculo(_):
        with database.begin() as session:
            session.execute(update(ClassroomParticipant).values(front_end_id=novo_id))
        return ()

    conta.classrooms.get_classroom_statistics.side_effect = mudar_vinculo
    job = Job(
        credentials=CREDENCIAIS,
        classroom_id=id_da_turma(PASSADA.id),
        steps=(Step.of(sync_statistics), Step.of(sync_wrapped)),
    )
    assert logado.portal.call(run_job, Database(async_database), job) == []
    membros = conta.classrooms.list_classroom_members
    frequencia = conta.classrooms.get_classroom_frequency
    if novo_id:
        membros.assert_awaited_once_with(novo_id, allow_missing_faculty=False)
        frequencia.assert_awaited_once_with(novo_id)
    else:
        membros.assert_not_awaited()
        frequencia.assert_not_awaited()


def test_turma_fora_do_wrapped_nao_consulta_pausa_no_redis(client, conta, monkeypatch):
    redis = AsyncMock()
    monkeypatch.setattr(missing_members, "redis_client", lambda: redis)
    conta.classrooms.list_classrooms.return_value = [ANTIGA]
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    redis.mget.assert_not_awaited()
    conta.classrooms.list_classroom_members.assert_awaited_once()


@pytest.mark.parametrize(("total", "libera"), [(5, True), (4, False), (15, True)])
def test_falha_interna_duas_vezes_respeita_limite_e_recupera(
    logado, conta, total, libera, database, monkeypatch, eventos
):
    turmas = [
        PASSADA.model_copy(update={"id": f"ABC{i}", "number": f"{i:02}"})
        for i in range(total)
    ]
    conta.classrooms.list_classrooms.return_value = turmas
    calls = Counter()

    def listar(codigo, **kwargs):
        calls[codigo] += 1
        if codigo == "ABC0" and calls[codigo] <= 2:
            raise ClassroomUnavailable("Erro interno")
        return participantes(codigo)

    conta.classrooms.list_classroom_members.side_effect = listar
    logado.get(PROGRESS)
    assert logado.get(PROGRESS).json()["synced"] == (total if libera else total - 1)
    log = eventos("request.completed", route=PROGRESS)[-1]
    assert log["wrapped_unavailable_members"] == 1
    assert log["wrapped_pending_members"] == (0 if libera else 1)
    response = logado.get("/me/wrapped", headers=CACHED)
    assert response.status_code == (200 if libera else 504)
    if libera:
        assert response.json()["partial_members"]
        assert response.json()["attendance"]["presences"] == total
    assert calls["ABC0"] == 2
    with database() as session:
        assert (
            session.scalar(
                select(Classroom).where(Classroom.number == "00")
            ).members_synced_at
            is None
        )
    monkeypatch.setattr(missing_members, "monotonic", lambda: float("inf"))
    logado.get(PROGRESS)
    assert calls["ABC0"] == 3
    assert not logado.get("/me/wrapped", headers=CACHED).json()["partial_members"]


@pytest.mark.parametrize("falha", ["participantes", "frequencia", "mencoes"])
def test_parcial_nao_ignora_outras_falhas(logado, conta, falha):
    conta.classrooms.list_classrooms.return_value = [
        PASSADA.model_copy(update={"id": f"ABC{i}", "number": f"{i:02}"})
        for i in range(5)
    ]

    def listar(codigo, **kwargs):
        if codigo == "ABC0":
            if falha == "participantes":
                raise SigaaParseError("formato inesperado")
            raise ClassroomUnavailable("Erro interno")
        return participantes(codigo)

    conta.classrooms.list_classroom_members.side_effect = listar
    if falha == "frequencia":
        conta.classrooms.get_classroom_frequency.side_effect = SigaaParseError(
            "frequencia"
        )
    if falha == "mencoes":
        conta.classrooms.list_grades.side_effect = SigaaParseError("mencoes")
    logado.get(PROGRESS)
    progress = logado.get(PROGRESS).json()
    assert progress["synced"] < 5 or not progress["grades_synced"]
    assert logado.get("/me/wrapped", headers=CACHED).status_code == 504


def test_erro_diferente_na_primeira_tentativa_nao_libera_parcial(logado, conta):
    conta.classrooms.list_classrooms.return_value = [
        PASSADA.model_copy(update={"id": f"ABC{i}", "number": f"{i:02}"})
        for i in range(5)
    ]
    errors = iter(
        [SigaaParseError("formato inesperado"), ClassroomUnavailable("Erro interno")]
    )

    def listar(codigo, **kwargs):
        if codigo == "ABC0":
            raise next(errors)
        return participantes(codigo)

    conta.classrooms.list_classroom_members.side_effect = listar
    logado.get(PROGRESS)
    assert logado.get("/me/wrapped", headers=CACHED).status_code == 504


async def test_timeout_ao_gravar_no_redis_preserva_pausa_local(monkeypatch):
    redis = AsyncMock()
    redis.set.side_effect = TimeoutError
    redis.mget.side_effect = [["1"], [None, "1"]]
    monkeypatch.setattr(missing_members, "redis_client", lambda: redis)
    monkeypatch.setattr(missing_members, "_local", {})
    link = OwnLink(
        ClassroomParticipant(id=uuid4(), classroom_id=uuid4(), classroom=Classroom()),
        "ABC",
    )
    other = OwnLink(
        ClassroomParticipant(id=uuid4(), classroom_id=uuid4(), classroom=Classroom()),
        "DEF",
    )
    await missing_members.mark_unavailable(link.row.id)
    assert await missing_members.unavailable_members([link]) == {link.row.classroom_id}
    redis.mget.assert_not_awaited()
    assert await missing_members.unavailable_members([link, other]) == {
        link.row.classroom_id,
        other.row.classroom_id,
    }
    monkeypatch.setattr(missing_members, "monotonic", lambda: float("inf"))
    assert await missing_members.unavailable_members([link, other]) == {
        other.row.classroom_id
    }


def test_pausa_compartilhada_pelo_redis_expira(logado, conta, redis, monkeypatch):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    conta.classrooms.list_classroom_members.side_effect = ClassroomUnavailable(
        "Erro interno"
    )
    logado.get(PROGRESS)
    monkeypatch.setattr(missing_members, "_local", {})
    [key] = redis.dados.keys("*:wrapped:members:*")
    assert 0 < redis.dados.ttl(key) <= 300
    logado.get(PROGRESS)
    assert conta.classrooms.list_classroom_members.await_count == 2


def test_resgate_apos_a_pausa_nao_busca_participantes(
    logado, conta, database, monkeypatch
):
    conta.classrooms.list_classrooms.return_value = [
        PASSADA.model_copy(update={"id": f"ABC{i}", "number": f"{i:02}"})
        for i in range(5)
    ]

    def listar(codigo, **kwargs):
        if codigo == "ABC0":
            raise ClassroomUnavailable("Erro interno")
        return participantes(codigo)

    conta.classrooms.list_classroom_members.side_effect = listar
    logado.get(PROGRESS)
    wrapped = logado.get("/me/wrapped").json()
    assert wrapped["partial_members"]
    emblema = wrapped["persona"]
    with database.begin() as session:
        session.add(
            Badge(
                key=emblema,
                name="Emblema",
                description="Descrição",
                image_path="badges/emblema.svg",
                icon_path="badges/emblema-icon.svg",
            )
        )
    monkeypatch.setattr(missing_members, "monotonic", lambda: float("inf"))
    conta.classrooms.list_classroom_members.reset_mock()

    response = logado.post("/me/wrapped/badge", json={"badge": emblema})

    assert response.status_code == 201
    conta.classrooms.list_classroom_members.assert_not_called()
