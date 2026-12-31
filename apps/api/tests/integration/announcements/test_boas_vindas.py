import pytest

from .helpers import enderecar, ids, publicar

LOGIN = {"registration": "251000000", "password": "senha123"}


def _entrar(client) -> None:
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200


def test_primeiro_login_recebe_as_boas_vindas_uma_vez(client, redis, stub_sigaa):
    publicar(redis, "welcome", "outro")
    _entrar(client)
    assert ids(client) == ["welcome"]
    assert client.post("/announcements/welcome/read").status_code == 204
    _entrar(client)
    assert ids(client) == []


def test_conta_ja_registrada_nao_recebe(client, redis, stub_sigaa, usuario):
    publicar(redis, "welcome")
    _entrar(client)
    assert ids(client) == []


def test_sem_boas_vindas_publicadas_nao_acumula_usuarios(client, redis, stub_sigaa):
    _entrar(client)
    assert not redis.dados.exists("followw:announcements:welcome:users")


def test_exclusao_limpa_as_listas_e_a_volta_recebe_de_novo(client, redis, stub_sigaa):
    publicar(redis, "welcome", "wrapped")
    _entrar(client)
    [usuario] = redis.dados.smembers("followw:announcements:welcome:users")
    enderecar(redis, "wrapped", usuario)
    client.post("/announcements/welcome/read")
    assert client.delete("/me/data").status_code == 204
    assert redis.dados.keys("followw:announcements:*") == []
    _entrar(client)
    assert ids(client) == ["welcome"]


@pytest.mark.parametrize("publicado", ["", "invalid"])
def test_login_funciona_sem_avisos_validos(client, redis, stub_sigaa, publicado):
    redis.dados.set("followw:announcements", publicado)
    _entrar(client)
