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
@pytest.mark.parametrize("vigencia", ["2026.1", None])
def test_matriz_oficial_independe_do_ingresso(scene, stub_sigaa, active, vigencia):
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
        curriculum_code="100/2", valid_from=vigencia, components=()
    )
    assert codes(scene.get()) == ["A"]
    assert scene.client.get("/me").json()["curriculum_sigaa_id"] == 12
    read.assert_awaited_once()


@pytest.mark.parametrize(
    ("vigencias", "informada"),
    [
        ([], "2024.2"),
        (["2024.2", "2024.2"], "2024.2"),
        (["2024.2"], "2025.1"),
        (["2024.2", "2025.1"], None),
        ([], None),
    ],
)
def test_matriz_sem_correspondencia_unica(
    scene, stub_sigaa, vigencias, informada, eventos
):
    from sigaa_client import Transcript

    for vigencia in vigencias:
        scene.curriculum(code="100/2", valid_from=vigencia)
    scene.user(transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/2", valid_from=informada, components=()
    )
    assert scene.request().status_code == 422
    assert scene.request().status_code == 422
    assert (
        len(
            eventos(
                "request.completed",
                status_code=422,
                reason="curriculum_not_found",
                transcript_synced=True,
            )
        )
        == 2
    )
    (log,) = eventos("sync.task.completed", curriculum_code="100/2")
    assert log["curriculum_valid_from"] == informada
    assert log["course_id"] is not None
    assert log["curriculum_match"] == (
        "ambiguous" if len(vigencias) > 1 else "not_found"
    )
    assert scene.client.get("/me").json()["curriculum_sigaa_id"] is None
    read.assert_awaited_once()


def test_log_sem_curso_nao_expoe_texto_inesperado_do_pdf(scene, stub_sigaa, eventos):
    from sigaa_client import Transcript

    scene.user(transcript_synced_at=None, course_id=None, curriculum_id=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="251000000", valid_from=None, components=()
    )
    assert scene.client.get("/me").status_code == 200
    (log,) = eventos("sync.task.completed", curriculum_match="missing_course")
    assert log["course_id"] is None
    assert log["curriculum_code"] is None


def test_sem_matriz_nao_sincroniza_turmas_nem_mencoes(scene, stub_sigaa):
    from sigaa_client import SigaaError, Transcript

    scene.user(
        transcript_synced_at=None,
        classrooms_synced_at=None,
        grades_synced_at=None,
    )
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="999/1", valid_from="2024.2", components=()
    )
    stub_sigaa.classrooms.list_classrooms.side_effect = SigaaError("SIGAA fora do ar")
    stub_sigaa.classrooms.list_grades.side_effect = SigaaError("SIGAA fora do ar")

    assert scene.request().status_code == 422
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()
    stub_sigaa.classrooms.list_grades.assert_not_awaited()


async def test_historico_identifica_matriz_sem_ingresso(scene, assign, stub_sigaa):
    from sigaa_client import Transcript

    await assign(entry=None)
    scene.user(curriculum_id=None, transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=()
    )
    assert scene.request().status_code == 200
    with scene.db() as session:
        assert session.get(User, scene.user_id).curriculum_id == scene.matrix


@pytest.mark.parametrize("vigencia", ["2020.1", None])
async def test_matriz_de_outro_curso_nao_serve(scene, assign, stub_sigaa, vigencia):
    from sigaa_client import Transcript

    await assign(course="OUTRO CURSO")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1", valid_from=vigencia, components=()
    )
    assert scene.request().status_code == 422
    read.assert_awaited_once()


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


async def test_sync_do_perfil_zera_a_matriz_quando_o_curso_muda(scene, assign):
    def curriculum_id():
        with scene.db.begin() as session:
            return session.get(User, scene.user_id).curriculum_id

    await assign()
    assert curriculum_id() == scene.matrix
    await assign(course="OUTRO CURSO")
    assert curriculum_id() is None
