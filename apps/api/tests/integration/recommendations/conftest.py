import pytest
from sigaa_client import (
    Credentials,
)
from sigaa_client import UserLevel as SigaaUserLevel
from sigaa_client import UserProfile as SigaaUserProfile

from api.modules.me.repository import UserRepository
from api.modules.recommendations.service import _rank, _student

from .helpers import (
    NOW,
    Scenario,
)


@pytest.fixture
def scene(database, client, cookies, stub_sigaa):
    client.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha"))
    )
    return Scenario(database, client)


@pytest.fixture
def ranked(scene, async_database):
    """O ranking interno, com score e pontos que a API não expõe."""

    async def run():
        async with async_database() as session:
            user = await UserRepository(session).get_by_registration("251000000")
            student = await _student(session, user)
            _, items = await _rank(session, student)
            return items

    return run


@pytest.fixture
def assign(scene, async_database):
    """Grava o perfil de um vínculo acadêmico."""

    async def run(
        entry="2025.1",
        course="ENGENHARIA DE SOFTWARE",
        registration="251000000",
        login=None,
        modality=None,
    ):
        profile = SigaaUserProfile(
            name="Aluno",
            registration=registration,
            photo=None,
            bio=None,
            unit="FCTE",
            course=course,
            degree="Bacharelado",
            shift=None,
            modality=modality,
            entry_semester=entry,
            integralization=None,
            workload=None,
            ira=None,
            mp=None,
            level=SigaaUserLevel.GRADUACAO,
        )
        async with async_database() as session:
            await UserRepository(session).save_profile(profile, NOW, login)
            await session.commit()

    return run
