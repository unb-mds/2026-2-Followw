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
    """Revalida perfil e histórico e devolve as matérias concluídas."""
    assert scene.client.get("/me", headers=REFRESH).status_code == 200
    response = scene.client.get("/me/subjects")
    assert response.status_code == 200, response.text
    return response.json()


def _fulfilled(*codes):
    return {code: {"status": "fulfilled", "hours": 60} for code in codes}


def test_cumpridas_saem_das_recomendacoes_e_satisfazem_requisitos(
    scene, stub_sigaa, eventos
):
    scene.subject("CUMPRIDA", kind="required")
    scene.subject("POSTERIOR", kind="required", prerequisites=[["CUMPRIDA"]])
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history("CUMPRIDA", "FORA_DO_CATALOGO", "XYZ9999")

    assert _me(scene) == _fulfilled("CUMPRIDA")
    (log,) = eventos("transcript.unknown_subjects")
    assert log["skipped_count"] == 2
    assert log["skipped_subjects"] == "XYZ9999"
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
    assert _me(scene) == _fulfilled("A") | {"B": {"status": "dispensed", "hours": 60}}
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.transcript_synced_at == stamp
        assert user.curriculum_id == scene.matrix
        assert session.get(UserCompletedSubject, (user.id, "B")).status == "DISP"
        assert session.get(UserCompletedSubject, (user.id, "A")).grade == "SS"
        assert (user.ira, user.mp) == (3.5, 4.0)


def test_atividades_aprovadas_sem_turma_preservam_repeticoes_e_carga_do_pdf(
    scene, stub_sigaa
):
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=tuple(
            TranscriptComponent(code="MON", status="APR", semester=term, hours=30)
            for term in ("2025.2", "2026.1")
        ),
    )
    for _ in range(2):
        assert _me(scene) == {"MON": {"status": "approved", "hours": 60}}
    read.return_value = _history()
    assert _me(scene) == {}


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
    assert _me(scene) == _fulfilled("A", "B") | {
        "C": {"status": "dispensed", "hours": 60}
    }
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

    resolve_grades = service.resolve_grades

    async def atualiza_historico_durante_as_mencoes(*args):
        result = await resolve_grades(*args)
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
        service, "resolve_grades", atualiza_historico_durante_as_mencoes
    )
    assert codes(scene.get()) == ["NOVA"]


def test_dispensa_libera_posterior_sem_conceder_anterior(scene, stub_sigaa):
    scene.subject("ANTERIOR")
    scene.subject("MEIO", prerequisites=[["ANTERIOR"]])
    scene.subject("POSTERIOR", prerequisites=[["MEIO"]])
    scene.user(transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(TranscriptComponent(code="MEIO", status="DISP"),),
    )
    assert set(codes(scene.get())) == {"ANTERIOR", "POSTERIOR"}
    assert scene.client.get("/me/subjects").json() == {
        "MEIO": {"status": "dispensed", "hours": 60}
    }


def test_mudanca_apenas_de_nivel_limpa_historico(scene, stub_sigaa):
    from sigaa_client import UserLevel

    scene.subject("A")
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history("A")
    assert _me(scene) == _fulfilled("A")
    profile = stub_sigaa.profile.get_profile
    profile.return_value = profile.return_value.model_copy(
        update={"level": UserLevel.MESTRADO}
    )
    assert _me(scene) == {}
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.course_id == scene.course_id
        assert user.transcript_synced_at is None
        assert user.curriculum_id is None
    read.assert_awaited_once()


def test_historico_ausente_no_perfil_agenda_e_atualiza_matriz(scene, fila, stub_sigaa):
    scene.user(transcript_synced_at=None, curriculum_id=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history()
    assert scene.client.get("/me").json()["transcript_synced_at"] is None
    assert [step.task for job in fila.jobs for step in job.steps] == ["sync_transcript"]
    profile = scene.client.get("/me").json()
    assert profile["transcript_synced_at"]
    assert profile["curriculum_sigaa_id"]
    read.assert_awaited_once()


def test_max_age_resolve_historico_ausente_mesmo_com_perfil_recente(scene, stub_sigaa):
    scene.user(transcript_synced_at=None, curriculum_id=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = _history()
    assert (
        scene.client.get(
            "/me/subjects", headers={"Cache-Control": "only-if-cached"}
        ).status_code
        == 504
    )
    read.assert_not_awaited()
    profile = scene.client.get("/me", headers={"Cache-Control": "max-age=3600"}).json()
    assert profile["curriculum_sigaa_id"]
    read.assert_awaited_once()


def test_idade_e_falha_de_autenticacao_na_revalidacao_do_historico(scene, stub_sigaa):
    from sigaa_client import AuthenticationFailed

    scene.user(transcript_synced_at=NOW - timedelta(days=2))
    assert int(scene.client.get("/me").headers["age"]) >= 172800
    stub_sigaa.documents.get_transcript.side_effect = AuthenticationFailed(
        "Credenciais inválidas"
    )
    assert (
        scene.client.get("/me", headers={"Cache-Control": "max-age=3600"}).status_code
        == 401
    )


def test_salva_aprovacao_sem_turma_e_preserva_historico_se_ambiguo(scene, stub_sigaa):
    for code in ("A", "B", "C", "D", "E"):
        scene.subject(code)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(code="A", status="REP", grade="MI", semester="2024.1"),
            TranscriptComponent(code="A", status="CUMP", grade="SS"),
            TranscriptComponent(code="B", status="DISP"),
            TranscriptComponent(code="C", status="APR", grade="MS", semester="2024.2"),
            TranscriptComponent(code="D", status="MATR", semester="2025.1"),
            TranscriptComponent(code="E", status="TRANC", semester="2024.2"),
        ),
    )
    assert _me(scene) == _fulfilled("A") | {
        "B": {"status": "dispensed", "hours": 60},
        "C": {"status": "approved", "hours": 60},
    }
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        stamp = user.transcript_synced_at
        assert session.get(UserCompletedSubject, (user.id, "C")) is None
        assert session.get(UserCompletedSubject, (user.id, "D")) is None
        assert session.get(UserCompletedSubject, (user.id, "E")) is None

    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(code="A", status="DISP"),
            TranscriptComponent(code="A", status="CUMP"),
        ),
    )
    assert _me(scene) == _fulfilled("A") | {
        "B": {"status": "dispensed", "hours": 60},
        "C": {"status": "approved", "hours": 60},
    }
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.transcript_synced_at == stamp
        assert user.curriculum_id == scene.matrix
