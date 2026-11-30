import asyncio
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import httpx
import pytest
from sigaa_client import Credentials
from sqlalchemy import text

from api.db.enums import ClassroomRole
from api.db.main import Database
from api.db.models import Classroom, ClassroomParticipant, OAuthGrant, User
from api.main import app
from api.modules.me.profile import sync_profile
from api.modules.me.repository import UserRepository
from api.modules.oauth.clients import authenticate_client
from api.modules.oauth.scopes import Scope
from api.modules.oauth.tokens import create_token_pair
from api.sync.engine import Job, Step
from api.sync.queue import JOBS_URL, encode_job


def _concurrent(jar):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
        cookies=jar,
    )


@pytest.mark.parametrize("em_execucao", [False, True])
def test_job_antigo_nao_restaura_dados(
    client, conta, database, qstash, stub_sigaa, em_execucao
):
    job = Job(
        credentials=Credentials(registration="251000000", password="senha123"),
        steps=(Step.of(sync_profile),),
        started_at=datetime.now(UTC),
    )
    body = encode_job(job)
    if em_execucao:
        jar = dict(client.cookies)

        async def read_profile():
            async with _concurrent(jar) as concurrent:
                assert (await concurrent.delete("/me/data")).status_code == 204
            return stub_sigaa.profile.get_profile.return_value

        stub_sigaa.profile.get_profile.side_effect = read_profile
    else:
        assert client.delete("/me/data").status_code == 204
    result = client.post(
        "/jobs",
        content=body,
        headers={"Upstash-Signature": qstash.sign(JOBS_URL, body)},
    )
    assert result.status_code == 204
    with database() as session:
        assert session.get(User, conta.user).ira is None


def test_edicao_de_perfil_em_andamento_nao_restaura_dados(
    client, conta, database, stub_sigaa
):
    jar = dict(client.cookies)

    async def update_profile(**_):
        async with _concurrent(jar) as concurrent:
            assert (await concurrent.delete("/me/data")).status_code == 204
        return stub_sigaa.profile.get_profile.return_value

    stub_sigaa.profile.update_profile = AsyncMock(side_effect=update_profile)
    result = client.patch(
        "/me/profile",
        headers={"origin": "https://followw.app"},
        data={"bio": "teste", "photo_action": "keep"},
    )
    assert result.status_code == 409
    with database() as session:
        assert session.get(User, conta.user).ira is None


def test_trava_da_exclusao_nao_bloqueia_vinculos_gravados_por_colegas(
    conta, async_database, database
):
    with database.begin() as session:
        classroom = Classroom(subject_code="CIC0001", number="03", semester="2026.2")
        session.add(classroom)
        session.flush()
        classroom_id = classroom.id

    async def scenario():
        async with async_database() as account, async_database() as peer:
            await UserRepository(account).get_by_registration(
                "251000000", for_update=True
            )
            await peer.execute(text("SET LOCAL lock_timeout = '1s'"))
            # A FK para o usuário trava a linha só para chave: não espera a conta.
            peer.add(
                ClassroomParticipant(
                    user_id=conta.user,
                    classroom_id=classroom_id,
                    role=ClassroomRole.ALUNO,
                    member=True,
                )
            )
            await peer.commit()
            await account.rollback()

    asyncio.run(scenario())


def test_renovacao_do_app_proprio_nao_trava_com_a_exclusao(
    client, conta, applications, async_database
):
    own, _ = applications
    pair = asyncio.run(
        Database(async_database).write(
            lambda session: create_token_pair(
                session,
                client_id=own["client_id"],
                credentials=Credentials(registration="251000000", password="senha123"),
                accepted=[Scope.PROFILE],
                authenticated_client=True,
            )
        )
    )
    jar = dict(client.cookies)

    async def race():
        async with async_database() as renewal, _concurrent(jar) as concurrent:
            await renewal.execute(text("SET LOCAL lock_timeout = '3s'"))
            # Mesma ordem da renovação: o app (compartilhado) e depois a autorização.
            await authenticate_client(
                renewal, own["client_id"], own["client_secret"], proof=None
            )
            deletion = asyncio.create_task(concurrent.delete("/me/data"))
            await asyncio.sleep(0.3)
            assert await renewal.get(OAuthGrant, pair.grant_id, with_for_update=True)
            await renewal.commit()
            return await asyncio.wait_for(deletion, timeout=5)

    assert client.portal.call(race).status_code == 204
