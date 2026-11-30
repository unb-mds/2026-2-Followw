import asyncio

import httpx
from sigaa_client import Credentials
from sqlalchemy import text

from api.db.enums import ClassroomRole
from api.db.main import Database
from api.db.models import Classroom, ClassroomParticipant, OAuthGrant
from api.main import app
from api.modules.me.repository import UserRepository
from api.modules.oauth.clients import authenticate_client
from api.modules.oauth.scopes import Scope
from api.modules.oauth.tokens import create_token_pair


def _concurrent(jar):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
        cookies=jar,
    )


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
