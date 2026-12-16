from datetime import timedelta

from sigaa_client import (
    DocumentUnavailable,
    SigaaParseError,
    Transcript,
    TranscriptComponent,
)

from api.db.models import User, UserCompletedSubject

from .helpers import NOW, codes

REFRESH = {"Cache-Control": "no-cache"}


def _history(*codes):
    return Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=tuple(
            TranscriptComponent(code=code, status="CUMP") for code in codes
        ),
    )


def _me(scene):
    """Sincroniza o perfil, que lê o histórico, e devolve as matérias concluídas."""
    assert scene.client.get("/me", headers=REFRESH).status_code == 200
    response = scene.client.get("/me/subjects")
    assert response.status_code == 200, response.text
    return response.json()


def _fulfilled(*codes):
    return {code: {"status": "fulfilled", "hours": 60} for code in codes}


def test_cumpridas_saem_das_recomendacoes_e_satisfazem_requisitos(scene, stub_sigaa):
    scene.subject("CUMPRIDA", kind="required")
    scene.subject("POSTERIOR", kind="required", prerequisites=[["CUMPRIDA"]])
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history("CUMPRIDA", "FORA_DO_CATALOGO")

    assert _me(scene) == _fulfilled("CUMPRIDA")
    assert codes(scene.get()) == ["POSTERIOR"]


def test_historico_e_lido_uma_unica_vez(scene, stub_sigaa):
    scene.subject("A")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history("A")
    _me(scene)

    read.return_value = _history()
    assert scene.client.get("/me/subjects").json() == _fulfilled("A")
    assert read.await_count == 1
    assert _me(scene) == {}
    assert read.await_count == 2


def test_historico_indisponivel_e_tentado_de_novo(scene, stub_sigaa):
    scene.subject("A")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = DocumentUnavailable("Sem foto")
    assert _me(scene) == {}

    read.side_effect = None
    read.return_value = _history("A")
    assert _me(scene) == _fulfilled("A")
    assert read.await_count == 2


def test_troca_de_matricula_apaga_e_le_o_historico_de_novo(scene, stub_sigaa):
    scene.subject("A")
    scene.subject("B")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history("A")
    _me(scene)

    profile = stub_sigaa.profile.get_profile
    profile.return_value = profile.return_value.model_copy(
        update={"registration": "261000000"}
    )
    read.side_effect = DocumentUnavailable("Sem foto")
    assert _me(scene) == {}

    read.side_effect = None
    read.return_value = _history("B")
    assert _me(scene) == _fulfilled("B")
    assert read.await_count == 4


async def test_troca_de_matricula_no_mesmo_curso_limpa_a_matriz(scene, assign):
    scene.user(curriculum_id=None)
    await assign()
    scene.user(curriculum_id=scene.matrix)
    await assign(registration="261000000", login="251000000")
    with scene.db() as session:
        assert session.get(User, scene.user_id).curriculum_id is None


def test_historico_de_outra_matricula_e_ignorado(scene, stub_sigaa):
    scene.subject("A")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = SigaaParseError("Matrícula do histórico acadêmico não confere.")
    assert _me(scene) == {}

    read.side_effect = None
    read.return_value = _history("A")
    assert _me(scene) == _fulfilled("A")
    read.assert_awaited_with("251000000")


def test_expiracao_e_falha_preservam_ultimo_historico(scene, stub_sigaa):
    scene.subject("A")
    scene.subject("B")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(code="A", status="CUMP", grade="SS"),
            TranscriptComponent(code="B", status="DISP"),
        ),
    )
    scene.user(transcript_synced_at=NOW - timedelta(days=7))
    assert scene.client.get("/me").status_code == 200
    assert read.await_count == 1
    read.side_effect = SigaaParseError("PDF inválido")
    with scene.db() as session:
        stamp = session.get(User, scene.user_id).transcript_synced_at
    assert _me(scene) == _fulfilled("A")
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.transcript_synced_at == stamp
        assert user.curriculum_id == scene.matrix
        assert session.get(UserCompletedSubject, (user.id, "B")).status == "DISP"
        assert session.get(UserCompletedSubject, (user.id, "A")).grade == "SS"
        assert (user.ira, user.mp) == (3.5, 4.0)


def test_aproveitamentos_e_dispensas_nao_entram_nas_turmas_do_simulador(
    scene, stub_sigaa
):
    for code in ("A", "B", "C"):
        scene.subject(code)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(code="A", status="CUMP", grade="SS"),
            TranscriptComponent(code="B", status="CUMP"),
            TranscriptComponent(code="C", status="DISP"),
        ),
    )
    assert _me(scene) == _fulfilled("A", "B")
    response = scene.client.get("/classrooms", params={"semester": "all"})
    assert response.status_code == 200
    assert response.json() == []
    stub_sigaa.classrooms.list_grades.assert_not_awaited()


async def test_download_antigo_nao_sobrescreve_outro_vinculo(
    scene, async_database, assign
):
    from api.modules.me.transcript import TranscriptRepository

    scene.subject("A")
    with scene.db() as session:
        original = session.get(User, scene.user_id)
    await assign(registration="261000000", login="251000000")
    async with async_database.begin() as session:
        await TranscriptRepository(session).save(original, _history("A"), NOW)
    with scene.db() as session:
        current = session.get(User, scene.user_id)
        assert current.transcript_synced_at is None
        assert current.curriculum_id is None
        assert session.get(UserCompletedSubject, (current.id, "A")) is None


def test_ranking_le_matriz_e_concluidas_depois_de_atualizar_mencoes(
    scene, monkeypatch, async_database
):
    from datetime import UTC, datetime

    from api.modules.me.transcript import TranscriptRepository
    from api.modules.recommendations import service

    scene.subject("ANTIGA")
    scene.subject("NOVA", kind=None)
    matrix = scene.curriculum(code="200/1", valid_from="2025.1")
    scene.component("NOVA", kind="optional", matrix=matrix)
    assert codes(scene.get()) == ["ANTIGA"]
    with scene.db() as session:
        previous = session.get(User, scene.user_id)

    completed_subjects = service.completed_subjects

    async def atualiza_historico_durante_as_mencoes(*args):
        result = await completed_subjects(*args)
        transcript = Transcript(
            curriculum_code="200/1",
            valid_from="2025.1",
            components=(TranscriptComponent(code="ANTIGA", status="CUMP"),),
        )
        async with async_database.begin() as session:
            await TranscriptRepository(session).save(
                previous, transcript, datetime.now(UTC)
            )
        return result

    monkeypatch.setattr(
        service, "completed_subjects", atualiza_historico_durante_as_mencoes
    )
    assert codes(scene.get()) == ["NOVA"]
