from datetime import UTC, datetime

import pytest
from sqlalchemy import update

from api.cookies import ACCESS_COOKIE_NAME
from api.db.models import User

from .helpers import _envelhecer


@pytest.fixture
def conta_em_dia(logado, conta, fila):
    conta.classrooms.list_classrooms.return_value = []
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    conta.reset()
    fila.jobs.clear()
    return conta


def test_refresh_considera_perfil_atualizado_durante_o_login(
    logado, conta_em_dia, database, async_database, fila
):
    _envelhecer(database, User.profile_synced_at, hours=13)
    logado.cookies.delete(ACCESS_COOKIE_NAME)

    async def autenticar():
        async with async_database.begin() as session:
            await session.execute(
                update(User).values(profile_synced_at=datetime.now(UTC))
            )
        return "app14~NOVO"

    conta_em_dia.authenticate.side_effect = autenticar
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    conta_em_dia.authenticate.assert_awaited_once()
    assert fila.jobs == []
