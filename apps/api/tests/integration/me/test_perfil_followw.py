from pydantic import SecretStr
from sigaa_client import (
    Credentials,
)

from api.modules.me.repository import UserRepository

from .helpers import (
    CREDENCIAIS,
)


def test_perfil_followw_aceita_display_name_no_limite(client, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    nome = "a" * 24

    response = client.patch("/me/profile", json={"displayName": nome})

    assert response.status_code == 200
    assert response.json() == {"displayName": nome, "badges": []}
    assert client.get("/me/profile").json() == response.json()


def test_perfil_followw_de_outra_conta_nao_e_lido_nem_alterado(client, cookies):
    outra = Credentials(registration="251000001", password=SecretStr("senha123"))
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    assert client.patch("/me/profile", json={"displayName": "Ana"}).status_code == 200

    client.cookies.clear()
    client.cookies.update(cookies(refresh=outra))
    assert client.get("/me/profile").json() == {"displayName": None, "badges": []}
    assert client.patch("/me/profile", json={"displayName": "Bia"}).status_code == 200
    assert client.get("/me/profile").json() == {"displayName": "Bia", "badges": []}

    client.cookies.clear()
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    assert client.get("/me/profile").json() == {"displayName": "Ana", "badges": []}


def test_patch_sem_campos_preserva_o_perfil_followw(client, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.patch("/me/profile", json={"displayName": "Ana"})

    response = client.patch("/me/profile", json={})

    assert response.json() == {"displayName": "Ana", "badges": []}


def test_perfil_followw_rejeita_input_invalido(client, cookies, subtests):
    for body in [
        {"displayName": "a" * 25},
        {"displayName": ""},
        {"displayName": "   "},
        # Campos fora do perfil recebem 422.
        {"defaultRuCampus": "Gama"},
        {"theme": "dark"},
    ]:
        with subtests.test(body=body):
            client.cookies.update(cookies(refresh=CREDENCIAIS))

            response = client.patch("/me/profile", json=body)

            assert response.status_code == 422
            assert client.get("/me/profile").json() == {
                "displayName": None,
                "badges": [],
            }


def test_perfil_followw_remove_espacos_do_display_name(client, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    response = client.patch("/me/profile", json={"displayName": "  Ana  "})

    assert response.json()["displayName"] == "Ana"


def test_perfil_followw_sobrevive_ao_sync_criando_o_usuario_ao_mesmo_tempo(
    client, cookies, monkeypatch
):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.patch("/me/profile", json={"displayName": "Ana"})
    original = UserRepository.get_by_registration
    calls = 0

    # Simula o sync do perfil gravando o usuário entre a leitura e o insert.
    async def get_by_registration(self, registration):
        nonlocal calls
        calls += 1
        return None if calls == 1 else await original(self, registration)

    monkeypatch.setattr(UserRepository, "get_by_registration", get_by_registration)

    response = client.patch("/me/profile", json={"displayName": "Bia"})

    assert response.status_code == 200
    assert response.json() == {"displayName": "Bia", "badges": []}


async def test_settings_retorna_vazio_quando_usuario_nao_tem_configuracoes(
    async_database,
):
    async with async_database() as session:
        settings = await UserRepository(session).get_settings("251000000")
        assert settings == {}


async def test_settings_salva_e_sobrescreve_preferencias(async_database):
    async with async_database() as session:
        repo = UserRepository(session)
        updated = await repo.update_settings(
            "251000000", {"displayName": "Discente Teste"}
        )
        assert updated == {"displayName": "Discente Teste"}
        await session.commit()

    async with async_database() as session:
        repo = UserRepository(session)
        updated = await repo.update_settings("251000000", {"displayName": "Outro"})
        assert updated == {"displayName": "Outro"}
        await session.commit()

    async with async_database() as session:
        repo = UserRepository(session)
        settings = await repo.get_settings("251000000")
        assert settings == {"displayName": "Outro"}


def test_perfil_followw_lista_os_emblemas_do_mais_recente_ao_mais_antigo(
    client, cookies, database
):
    from datetime import UTC, datetime

    from api.db.models import Badge, User, UserBadge

    client.cookies.update(cookies(refresh=CREDENCIAIS))
    client.patch("/me/profile", json={"displayName": "Ana"})
    with database.begin() as session:
        user = session.query(User).one()
        for dia, key in [(1, "antigo"), (3, "recente")]:
            session.add(
                Badge(
                    key=key,
                    name=key.title(),
                    description=f"Emblema {key}",
                    image_path=f"/badges/{key}.svg",
                    icon_path=f"/badges/{key}-icon.svg",
                )
            )
            session.add(
                UserBadge(
                    user_id=user.id,
                    badge_key=key,
                    source="wrapped-2026",
                    created_at=datetime(2026, 12, dia, tzinfo=UTC),
                )
            )

    body = client.get("/me/profile").json()

    assert body["displayName"] == "Ana"
    assert [badge["key"] for badge in body["badges"]] == ["recente", "antigo"]
    assert body["badges"][0] == {
        "key": "recente",
        "name": "Recente",
        "description": "Emblema recente",
        "imageUrl": "https://cdn.followw.app/badges/recente.svg",
        "iconUrl": "https://cdn.followw.app/badges/recente-icon.svg",
        "claimedAt": "2026-12-03T00:00:00Z",
    }
