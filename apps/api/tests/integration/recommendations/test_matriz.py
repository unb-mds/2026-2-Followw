import pytest

from api.db.models import (
    Course,
    Curriculum,
    TranscriptApproval,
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


@pytest.mark.parametrize(
    ("unidade", "vigencia", "duplicada", "corrige"),
    [
        (673, "2020.1", False, True),
        (673, None, False, True),
        (99, "2020.1", False, False),
        (673, "2025.1", False, False),
        (673, "2020.1", True, False),
    ],
)
async def test_historico_so_troca_para_homonimo_com_matriz_unica(
    scene, assign, stub_sigaa, unidade, vigencia, duplicada, corrige
):
    from sigaa_client import Transcript

    with scene.db.begin() as session:
        ead = Course(
            name="ENGENHARIA DE SOFTWARE",
            unit_id=unidade,
            degree="Bacharelado",
            shift="DIURNO",
            modality="A Distância",
            sigaa_id=123,
        )
        session.add(ead)
        session.flush()
        ead_id = ead.id
        for i in range(1 + duplicada):
            session.add(
                Curriculum(
                    course_id=ead_id,
                    sigaa_id=50 + i,
                    code="9296/2",
                    valid_from="2020.1",
                    created_year=2020,
                    active=True,
                    matrix="EAD",
                )
            )
    scene.user(curriculum_id=None, transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="9296/2", valid_from=vigencia, components=()
    )
    assert scene.request().status_code == (200 if corrige else 422)
    await assign()
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.course_id == (ead_id if corrige else scene.course_id)
        assert (user.curriculum.sigaa_id if user.curriculum else None) == (
            50 if corrige else None
        )
        assert user.transcript_synced_at is not None
    read.assert_awaited_once()


async def test_historico_corrige_vinculo_ead_para_presencial(scene, assign, stub_sigaa):
    from sigaa_client import Transcript

    with scene.db.begin() as session:
        ead = Course(
            name="ENGENHARIA DE SOFTWARE",
            unit_id=673,
            degree="Bacharelado",
            shift="DIURNO",
            modality="A Distância",
            sigaa_id=123,
        )
        session.add(ead)
        session.flush()
        user = session.get(User, scene.user_id)
        user.course_id = ead.id
        user.curriculum_id = user.transcript_synced_at = None
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=()
    )
    assert scene.request().status_code == 200
    await assign()
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert (user.course_id, user.curriculum_id) == (scene.course_id, scene.matrix)
        assert user.transcript_synced_at is not None
    read.assert_awaited_once()


@pytest.mark.parametrize("confirmada", [False, True])
@pytest.mark.parametrize("turno", ["DIURNO", "NOTURNO"])
async def test_perfil_ambiguo_preserva_historico_entre_homonimos(
    scene, assign, confirmada, turno
):
    with scene.db.begin() as session:
        course = session.get(Course, scene.course_id)
        course.shift = turno
        course.modality = "Presencial" if turno == "NOTURNO" else "A Distância"
        if not confirmada:
            session.get(User, scene.user_id).curriculum_id = None
        session.add(
            Course(
                name=course.name,
                unit_id=course.unit_id,
                degree="Bacharelado",
                shift="DIURNO",
                modality="Presencial",
                sigaa_id=123,
            )
        )
        approval = TranscriptApproval(user_id=scene.user_id, subject_code="MAT0001")
        session.add(approval)
        session.flush()
        approval_id = approval.id
    await assign(modality=None)
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.course_id == scene.course_id
        assert user.curriculum_id == (scene.matrix if confirmada else None)
        assert user.transcript_synced_at is not None
        assert session.get(TranscriptApproval, approval_id) is not None


async def test_perfil_explicito_corrige_modalidade_entre_homonimos(scene, assign):
    with scene.db.begin() as session:
        course = session.get(Course, scene.course_id)
        course.modality = "A Distância"
        session.get(User, scene.user_id).curriculum_id = None
        presencial = Course(
            name=course.name,
            unit_id=course.unit_id,
            degree="Bacharelado",
            shift="DIURNO",
            modality="Presencial",
            sigaa_id=123,
        )
        session.add(presencial)
        session.flush()
        presencial_id = presencial.id
    await assign(modality="Presencial")
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.course_id == presencial_id
        assert user.curriculum_id is None
        assert user.transcript_synced_at is None


async def test_perfil_explicito_preserva_curso_corrigido_pelo_historico(
    scene, assign, stub_sigaa
):
    from sigaa_client import Transcript

    with scene.db.begin() as session:
        course = session.get(Course, scene.course_id)
        course.modality = "Presencial"
        ead = Course(
            name=course.name,
            unit_id=course.unit_id,
            degree="Bacharelado",
            shift="DIURNO",
            modality="A Distância",
            sigaa_id=123,
        )
        session.add(ead)
        session.flush()
        ead_id = ead.id
        session.add(
            Curriculum(
                course_id=ead_id,
                sigaa_id=50,
                code="9296/2",
                valid_from="2020.1",
                created_year=2020,
                active=True,
                matrix="EAD",
            )
        )
    scene.user(curriculum_id=None, transcript_synced_at=None)
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="9296/2", valid_from="2020.1", components=()
    )
    assert scene.request().status_code == 200
    for _ in range(2):
        await assign(modality="Presencial")
        assert scene.request().status_code == 200
    with scene.db() as session:
        user = session.get(User, scene.user_id)
        assert user.course_id == ead_id
        assert user.curriculum.sigaa_id == 50
        assert user.transcript_synced_at is not None
    read.assert_awaited_once()
