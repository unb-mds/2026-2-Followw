from unittest.mock import AsyncMock

import pytest

from .helpers import (
    ATUAL,
    CREDENCIAIS,
    FREQUENCIA,
    PASSADA,
    POSTS,
    participantes,
)


@pytest.fixture
def conta(stub_sigaa, hoje):
    from datetime import date

    hoje(date(2026, 12, 3))
    stub_sigaa.classrooms.list_classrooms.return_value = [ATUAL, PASSADA]
    stub_sigaa.classrooms.list_classroom_members.side_effect = participantes
    stub_sigaa.classrooms.get_classroom_frequency = AsyncMock(return_value=FREQUENCIA)
    stub_sigaa.classrooms.list_classroom_posts = AsyncMock(return_value=POSTS)
    return stub_sigaa


@pytest.fixture
def logado(client, cookies):
    client.cookies.update(cookies(access="tok", refresh=CREDENCIAIS))
    return client
