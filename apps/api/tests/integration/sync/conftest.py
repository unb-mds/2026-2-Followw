import json

import httpx
import pytest
import respx

from .helpers import (
    ANTIGA,
    ATUAL,
    COLEGA,
    CREDENCIAIS,
    FATIA,
)


@pytest.fixture
def conta(stub_sigaa):
    stub_sigaa.classrooms.list_classrooms.return_value = [ATUAL, ANTIGA]
    stub_sigaa.classrooms.list_classroom_members.return_value = [COLEGA]
    stub_sigaa.classrooms.get_classroom_statistics.return_value = (FATIA,)
    return stub_sigaa


@pytest.fixture
def logado(client, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    return client


@pytest.fixture
def turma(client, stub_sigaa, cookies, fila, database):
    """Usuário com a turma AAA no cache e nenhum job pendente."""
    stub_sigaa.classrooms.list_classrooms.return_value = [ATUAL]
    stub_sigaa.classrooms.get_classroom_statistics.return_value = (FATIA,)
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    assert client.get("/classrooms").status_code == 200
    client.cookies.clear()
    fila.jobs.clear()
    stub_sigaa.reset()
    return stub_sigaa


class FakeRedis:
    """Redis REST de mentira: o `SET NX` da deduplicação e a cota sempre livre."""

    def __init__(self) -> None:
        self.chaves: dict[str, list] = {}
        self.fora = False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.fora:
            return httpx.Response(500, json={"error": "fora do ar"})
        command = json.loads(request.content)
        if command[0] == "EVAL":
            return httpx.Response(200, json={"result": 1})
        assert command[0] == "SET" and "NX" in command
        key, *opcoes = command[1], *command[3:]
        if key in self.chaves:
            return httpx.Response(200, json={"result": None})
        self.chaves[key] = opcoes
        return httpx.Response(200, json={"result": "OK"})


@pytest.fixture
def redis(monkeypatch):
    from api.core.config import settings

    url = "https://redis.followw.test"
    monkeypatch.setattr(settings, "upstash_redis_rest_url", url)
    monkeypatch.setattr(settings, "upstash_redis_rest_token", "redis-secret")
    fake = FakeRedis()
    with respx.MockRouter(assert_all_called=False) as router:
        router.post(url).mock(side_effect=fake)
        yield fake
