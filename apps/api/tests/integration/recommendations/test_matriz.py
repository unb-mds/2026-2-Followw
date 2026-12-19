import pytest
from sigaa_client import SigaaError, SigaaParseError, Transcript

from api.db.models import (
    Curriculum,
    CurriculumEquivalence,
    User,
)
from api.modules.me import profile as profile_module

from .helpers import (
    CATALOG_URL,
    codes,
)


@pytest.mark.parametrize("active", [True, False])
def test_matriz_oficial_independe_do_ingresso(scene, stub_sigaa, active):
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
    for _ in range(matches):
        scene.curriculum(code="100/2", valid_from="2024.2")
    scene.user(transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/2", valid_from="2024.2", components=()
    )
    assert scene.request().status_code == 200
    profile = scene.client.get("/me").json()
    assert profile["curriculum_sigaa_id"] is None
    assert profile["estimated_curriculum_sigaa_id"] is not None
    assert profile["transcript_synced_at"]
    read.assert_awaited_once()


def test_sem_matriz_nao_sincroniza_turmas_nem_mencoes(scene, stub_sigaa):
    scene.user(
        entry_semester=None,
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


async def test_matriz_de_outro_curso_nao_serve(scene, assign, stub_sigaa):
    await assign(course="OUTRO CURSO")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=()
    )
    assert scene.request().status_code == 422
    read.assert_awaited_once()


def test_sem_matriz_a_busca_comum_continua_funcionando(scene, stub_sigaa):
    scene.subject("A")
    scene.user(curriculum_id=None, entry_semester=None)
    (item,) = scene.client.get(CATALOG_URL, params={"unit": "673"}).json()["items"]
    assert item["kind"] is None
    stub_sigaa.classrooms.list_classrooms.assert_not_awaited()


def test_estima_por_turno_e_ingresso_ate_que_o_historico_identifique_a_oficial(
    scene, stub_sigaa
):
    scene.subject("OFICIAL")
    scene.subject("ESTIMADA", kind=None)
    expected = scene.curriculum(code="100/2", valid_from="2024.2", sigaa_id=12)
    scene.component("ESTIMADA", matrix=expected)
    scene.curriculum(code="100/3", valid_from="2025.1", shift="N")
    scene.curriculum(code="100/4", valid_from="2026.1")
    scene.user(curriculum_id=None, transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = SigaaParseError("Currículo ausente")

    assert codes(scene.get()) == ["ESTIMADA"]
    profile = scene.client.get(
        "/me", headers={"Cache-Control": "only-if-cached"}
    ).json()
    assert profile["estimated_curriculum_sigaa_id"] == 12
    assert profile["curriculum_sigaa_id"] is None
    assert profile["curriculum_subject_codes"] == ["ESTIMADA"]
    assert profile["transcript_synced_at"] is None
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.curriculum_id is None
        assert user.transcript_synced_at is None
        official = session.get(Curriculum, scene.matrix).sigaa_id

    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=()
    )
    assert codes(scene.get()) == ["OFICIAL"]
    profile = scene.client.get("/me").json()
    assert profile["curriculum_sigaa_id"] == official
    assert profile["estimated_curriculum_sigaa_id"] is None
    assert profile["transcript_synced_at"]
    assert read.await_count == 2


def test_busca_e_recomendacoes_usam_equivalencias_da_matriz_estimada(scene):
    scene.subject("FGA0108", kind="required", period=2)
    scene.subject("MAT0038", kind=None, offer=False)
    scene.user(curriculum_id=None)
    with scene.db.begin() as session:
        session.add(
            CurriculumEquivalence(
                curriculum_id=scene.matrix,
                subject_code="FGA0108",
                equivalences=[["MAT0038"]],
            )
        )
    busca = scene.client.get(CATALOG_URL, params={"code": "FGA0108"}).json()["items"]
    for item in (busca[0], scene.get()[0]):
        assert item["code"] == "FGA0108"
        assert item["specific_equivalences"][0][0]["code"] == "MAT0038"


def test_desligar_previsao_nao_altera_matriz_oficial_nem_cache(scene, monkeypatch):
    scene.subject("A")
    scene.user(curriculum_id=None)
    assert codes(scene.get()) == ["A"]
    monkeypatch.setattr(profile_module, "ENABLE_CURRICULUM_ESTIMATE", False)
    assert scene.request().status_code == 422
    assert scene.client.get("/me").json()["estimated_curriculum_sigaa_id"] is None
    scene.user(curriculum_id=scene.matrix)
    assert codes(scene.get()) == ["A"]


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
