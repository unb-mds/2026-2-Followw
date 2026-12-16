import asyncio
import base64
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Request
from pydantic import SecretStr
from sigaa_client import Credentials, SigaaClient
from sqlalchemy import select

from api.cookies import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    decrypt_cookie,
    read_refresh_cookie,
)
from api.db.models import User
from api.modules.auth.account import sync_account
from api.modules.me.transcript_sync import sync_transcript
from api.sync.engine import Step

CREDENCIAIS = Credentials(registration="251000000", password=SecretStr("senha123"))
LOGIN = {"registration": "251000000", "password": "senha123"}


@pytest.mark.parametrize("shadow", [False, True])
def test_registered_at_marca_o_primeiro_login_e_sobrevive_ao_refresh(
    client, sigaa, database, shadow
):
    old = datetime.now(UTC) - timedelta(days=30)
    if shadow:
        with database.begin() as session:
            session.add(
                User(
                    name="Participante",
                    registration=LOGIN["registration"],
                    created_at=old,
                )
            )
        with database() as session:
            assert session.scalar(select(User)).registered_at is None

    before = datetime.now(UTC)
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    with database() as session:
        user = session.scalar(
            select(User).where(User.registration == LOGIN["registration"])
        )
        registered = user.registered_at
        assert before <= registered <= datetime.now(UTC)
        if shadow:
            assert user.created_at == old

    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    assert client.post("/auth/sigaa/refresh").status_code == 204
    assert client.get("/me", headers={"Cache-Control": "no-cache"}).status_code == 200
    with database() as session:
        assert session.scalar(select(User)).registered_at == registered


def test_registered_at_nao_depende_do_job(client, sigaa, fila, database, monkeypatch):
    async def descartar(job):
        return False

    monkeypatch.setattr("api.sync.worker.claim", descartar)
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200
    with database() as session:
        user = session.scalar(select(User))
        assert user.registered_at is not None
        assert user.profile_synced_at is None


def test_login_rejeitado_nao_registra_o_usuario_sombra(client, sigaa, database):
    with database.begin() as session:
        session.add(User(name="Participante", registration=LOGIN["registration"]))
    sigaa.password = "different"
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 401
    with database() as session:
        assert session.scalar(select(User)).registered_at is None


def _expirados(jar) -> set[str]:
    """Nomes que a resposta mandou o navegador jogar fora."""
    return {
        nome
        for nome, morsel in jar.items()
        if morsel.value == "" and str(morsel["max-age"]) in ("0", "")
    }


def _payload(response, nome: str) -> dict:
    return decrypt_cookie(nome, response.cookies[nome])


def test_login_com_campos_invalidos_e_422(api, subtests):
    for case, body in {
        "sem-senha": {"registration": "251000000"},
        "sem-matricula": {"password": "senha123"},
        "vazio": {},
        "matricula-8": {"registration": "25100000", "password": "senha123"},
        "matricula-10": {"registration": "2510000000", "password": "senha123"},
        "matricula-11": {"registration": "25100000000", "password": "senha123"},
        "matricula-espaco": {"registration": "25100000 ", "password": "senha123"},
        "matricula-digitos-unicode": {
            "registration": "２５１００００００",
            "password": "senha123",
        },
        "senha-5": {"registration": "251000000", "password": "a" * 5},
        "senha-65": {"registration": "251000000", "password": "a" * 65},
    }.items():
        with subtests.test(case):
            assert api.post("/auth/sigaa", json=body).status_code == 422


def test_login_aceita_senha_com_64_caracteres(client, sigaa):
    sigaa.password = "a" * 64
    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "a" * 64}
    )
    assert response.status_code == 200


def test_login_guarda_a_sessao_e_as_credenciais(client, sigaa):
    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )

    assert response.status_code == 200
    assert response.json() == {"message": "Login successful"}
    # A sessão do cookie é a do login; a do sync da conta já foi encerrada.
    assert _payload(response, ACCESS_COOKIE_NAME)["session_token"] == "app14~TOKEN1"
    assert sigaa.valid_tokens == {"app14~TOKEN1"}
    # O refresh guarda a credencial porque a sessão do SIGAA é curta e só o
    # relogin a renova — não há refresh token do lado deles.
    assert _payload(response, REFRESH_COOKIE_NAME)["registration"] == "251000000"


def test_login_com_senha_errada_e_401(client, sigaa):
    sigaa.password = "outra"

    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "errada"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid credentials"
    assert ACCESS_COOKIE_NAME not in response.cookies


def test_login_com_sigaa_fora_do_ar_e_502(client, sigaa):
    sigaa.unavailable = True

    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )

    assert response.status_code == 502
    assert response.json()["detail"] == "SIGAA is unavailable"


def test_login_com_cas_fora_do_esperado_e_502(client, sigaa):
    sigaa.mode = "sem_cookie"

    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )

    assert response.status_code == 502
    assert response.json()["detail"] == "SIGAA is unavailable"


def test_logout_encerra_no_sigaa_e_apaga_os_cookies(
    client, sigaa, cookies, ler_cookies
):
    sigaa.valid_tokens.add("app14~VIVO")
    client.cookies.update(cookies(access="app14~VIVO", refresh=CREDENCIAIS))

    response = client.delete("/auth/sigaa")

    assert response.status_code == 200
    assert sigaa.logouts == 1
    assert "app14~VIVO" not in sigaa.valid_tokens
    assert _expirados(ler_cookies(response)) == {
        ACCESS_COOKIE_NAME,
        REFRESH_COOKIE_NAME,
    }


def test_logout_com_access_de_outra_conta_nao_encerra_a_sessao_dela(
    client, sigaa, cookies
):
    sigaa.valid_tokens.add("app14~DE-B")
    outra = Credentials(registration="252000000", password=SecretStr("outra"))
    client.cookies.update(
        {
            ACCESS_COOKIE_NAME: cookies(access="app14~DE-B", refresh=outra)[
                ACCESS_COOKIE_NAME
            ],
            REFRESH_COOKIE_NAME: cookies(refresh=CREDENCIAIS)[REFRESH_COOKIE_NAME],
        }
    )

    response = client.delete("/auth/sigaa")

    assert response.status_code == 200
    assert sigaa.logouts == 0
    assert "app14~DE-B" in sigaa.valid_tokens


def test_logout_sem_sessao_nao_chama_o_sigaa(client, sigaa):
    response = client.delete("/auth/sigaa")

    assert response.status_code == 200
    assert sigaa.logouts == 0


def test_logout_com_sigaa_fora_do_ar_ainda_desloga(client, sigaa, cookies, ler_cookies):
    """Falha na outra ponta não pode prender o usuário numa sessão morta aqui."""
    client.cookies.update(cookies(access="app14~VIVO", refresh=CREDENCIAIS))
    sigaa.unavailable = True

    response = client.delete("/auth/sigaa")

    assert response.status_code == 200
    assert ACCESS_COOKIE_NAME in _expirados(ler_cookies(response))


def test_logout_com_sigaa_lento_expira_os_dois_cookies(
    client, cookies, ler_cookies, monkeypatch
):
    cancelled = False

    async def logout_lento(self):
        nonlocal cancelled
        try:
            await asyncio.Event().wait()
        finally:
            cancelled = True

    monkeypatch.setattr(SigaaClient, "logout", logout_lento)
    monkeypatch.setattr("api.modules.auth.session._SIGAA_LOGOUT_TIMEOUT", 0.01)
    client.cookies.update(cookies(access="app14~VIVO", refresh=CREDENCIAIS))

    response = client.delete("/auth/sigaa")

    assert cancelled
    assert response.status_code == 200
    assert _expirados(ler_cookies(response)) == {
        ACCESS_COOKIE_NAME,
        REFRESH_COOKIE_NAME,
    }


def test_refresh_com_access_token_valido_nao_loga_na_requisicao(
    historico_valido, client, sigaa, cookies, fila
):
    client.cookies.update(cookies(access="app14~VIVO", refresh=CREDENCIAIS))

    response = client.post("/auth/sigaa/refresh")

    assert response.status_code == 204
    assert "set-cookie" not in response.headers
    # Sem nada no cache, o sync da conta sai num job, que loga sozinho e sai.
    assert [job.steps for job in fila.jobs] == [
        (Step.of(sync_account), Step.of(sync_transcript))
    ]
    assert (sigaa.logins, sigaa.logouts) == (1, 1)


def test_refresh_com_tudo_em_dia_nao_agenda_nada(historico_valido, client, sigaa, fila):
    client.post("/auth/sigaa", json=LOGIN)
    fila.jobs.clear()

    response = client.post("/auth/sigaa/refresh")

    assert response.status_code == 204
    assert fila.jobs == []


def test_refresh_sem_access_token_loga_e_agenda_o_sync(
    historico_valido, client, sigaa, cookies, fila
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    response = client.post("/auth/sigaa/refresh")

    assert response.status_code == 204
    assert _payload(response, ACCESS_COOKIE_NAME)["session_token"] == "app14~TOKEN1"
    [job] = fila.jobs
    assert (job.credentials, job.steps) == (
        CREDENCIAIS,
        (Step.of(sync_account), Step.of(sync_transcript)),
    )
    assert sigaa.valid_tokens == {"app14~TOKEN1"}


def test_refresh_com_senha_trocada_desloga(client, sigaa, ler_cookies):
    client.post("/auth/sigaa", json=LOGIN)
    client.cookies.delete(ACCESS_COOKIE_NAME)
    sigaa.password = "senha-nova"

    response = client.post("/auth/sigaa/refresh")

    assert response.status_code == 401
    assert _expirados(ler_cookies(response)) == {
        ACCESS_COOKIE_NAME,
        REFRESH_COOKIE_NAME,
    }


def test_refresh_sem_sessao_e_401(client, sigaa):
    assert client.post("/auth/sigaa/refresh").status_code == 401
    assert sigaa.logins == 0


def test_refresh_com_sigaa_fora_do_ar_e_502(client, sigaa, cookies, ler_cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    sigaa.unavailable = True

    response = client.post("/auth/sigaa/refresh")

    assert response.status_code == 502
    assert "set-cookie" not in response.headers


def _request(**cookies: str) -> Request:
    header = "; ".join(f"{k}={v}" for k, v in cookies.items())
    return Request(scope={"type": "http", "headers": [(b"cookie", header.encode())]})


def _b64decode(parte: str) -> bytes:
    return base64.urlsafe_b64decode(parte + "=" * (-len(parte) % 4))


def _visivel(token: str) -> str:
    parts = [token] + [_b64decode(p).decode("latin-1") for p in token.split(".")]
    return "\n".join(parts)


def test_login_nao_devolve_nenhum_segredo_legivel(client, sigaa):
    senha = "S3nh@-Muito-Secreta"
    sigaa.password = senha
    segredos = (senha, "251000000", "app14~TOKEN1")

    response = client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": senha}
    )

    assert response.status_code == 200
    brutos = response.headers.get_list("set-cookie")
    assert {h.split("=", 1)[0] for h in brutos} == {
        ACCESS_COOKIE_NAME,
        REFRESH_COOKIE_NAME,
    }
    for header in brutos:
        token = header.split("=", 1)[1].split(";", 1)[0]
        for segredo in segredos:
            assert segredo not in _visivel(token)
    session = read_refresh_cookie(_request(**dict(response.cookies)))
    assert session is not None
    assert session.credentials.registration == "251000000"
    assert session.credentials.password == SecretStr(senha)
    assert session.session_id


def test_login_atualiza_historico_ausente_mesmo_com_perfil_em_dia(
    client, sigaa, historico_valido, database
):
    assert client.post("/auth/sigaa", json=LOGIN).is_success
    historico_valido.assert_awaited_once()
    with database.begin() as session:
        session.scalars(select(User)).one().transcript_synced_at = None
    assert client.post("/auth/sigaa", json=LOGIN).is_success
    assert historico_valido.await_count == 2
    assert client.post("/auth/sigaa", json=LOGIN).is_success
    assert historico_valido.await_count == 2
