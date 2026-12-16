import pytest

from api.db.models import (
    Curriculum,
    User,
)

from .helpers import (
    CATALOG_URL,
    codes,
)


@pytest.mark.parametrize("active", [True, False])
def test_matriz_oficial_independe_do_ingresso(scene, stub_sigaa, active):
    from sigaa_client import Transcript

    scene.subject("A", kind=None)
    selected = scene.curriculum(
        code="100/2", valid_from="2026.1", active=active, sigaa_id=12
    )
    scene.component("A", kind="optional", matrix=selected)
    scene.user(transcript_synced_at=None, curriculum_id=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/2", valid_from="2026.1", components=()
    )
    assert codes(scene.get()) == ["A"]
    assert scene.client.get("/me").json()["curriculum_sigaa_id"] == 12
    read.assert_awaited_once()


@pytest.mark.parametrize("matches", [0, 2])
def test_matriz_sem_correspondencia_unica(scene, stub_sigaa, matches):
    from sigaa_client import Transcript

    for _ in range(matches):
        scene.curriculum(code="100/2", valid_from="2024.2")
    scene.user(transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/2", valid_from="2024.2", components=()
    )
    assert scene.request().status_code == 422
    assert scene.client.get("/me").json()["curriculum_sigaa_id"] is None
    read.assert_awaited_once()


@pytest.mark.parametrize("mode", ["opposite_shift", "other_course", "no_entry"])
async def test_sem_matriz_recomendacoes_sao_rejeitadas(scene, assign, mode):
    scene.subject("A", kind="required", period=None)
    scene.user(curriculum_id=None)
    entry, course = "2025.1", "ENGENHARIA DE SOFTWARE"
    if mode == "opposite_shift":
        with scene.db.begin() as session:
            session.get(Curriculum, scene.matrix).shift = "N"
    elif mode == "other_course":
        course = "OUTRO CURSO"
    else:
        entry = None
    await assign(entry=entry, course=course)
    assert scene.request().status_code == 422


def test_sem_matriz_a_busca_comum_continua_funcionando(scene, stub_sigaa):
    scene.subject("A")
    scene.user(curriculum_id=None)
    (item,) = scene.client.get(CATALOG_URL, params={"unit": "673"}).json()["items"]
    assert item["kind"] is None
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()


async def test_sync_do_perfil_nao_reavalia_matriz_ja_gravada(scene, assign):
    future = scene.curriculum(valid_from="2027.1")
    with scene.db.begin() as session:
        session.get(Curriculum, scene.matrix).active = False
    scene.user(curriculum_id=future)
    await assign(entry="2025.1")
    with scene.db.begin() as session:
        assert session.get(User, scene.user_id).curriculum_id == future


async def test_sync_do_perfil_zera_a_matriz_so_quando_o_curso_muda(scene, assign):
    def curriculum_id():
        with scene.db.begin() as session:
            return session.get(User, scene.user_id).curriculum_id

    await assign()
    assert curriculum_id() == scene.matrix
    await assign(course="OUTRO CURSO")
    assert curriculum_id() is None
