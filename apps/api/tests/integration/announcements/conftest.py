from datetime import UTC, datetime

import pytest
from sigaa_client import Credentials

from api.db.models import User


@pytest.fixture
def usuario(client, cookies, database) -> str:
    """Conta já registrada, com a sessão aberta no client; devolve o id."""
    with database.begin() as session:
        user = User(
            name="Estudante", registration="251000000", registered_at=datetime.now(UTC)
        )
        session.add(user)
        session.flush()
        user_id = str(user.id)
    client.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    return user_id
