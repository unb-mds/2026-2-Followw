from collections import Counter
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sigaa_client import ClassroomUnavailable, SigaaParseError
from sqlalchemy import select

from api.db.models import Badge, Classroom, ClassroomParticipant, OwnLink
from api.modules.wrapped import missing_members

from .helpers import PASSADA, participantes

PROGRESS = "/me/wrapped/progress"
CACHED = {"Cache-Control": "only-if-cached"}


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
    redis.mget.return_value = [None, "1"]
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
