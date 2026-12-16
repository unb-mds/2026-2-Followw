import pytest
from sigaa_client import Transcript

from .helpers import (
    ANTIGA,
    ATUAL,
    COLEGA,
    CREDENCIAIS,
    FATIA,
)


@pytest.fixture
def conta(stub_sigaa):
    stub_sigaa.documents.get_transcript.side_effect = None
    stub_sigaa.documents.get_transcript.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=()
    )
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
