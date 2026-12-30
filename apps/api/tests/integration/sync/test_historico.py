from datetime import UTC, datetime, timedelta

from httpx import ConnectError
from sigaa_client import (
    ClassroomGrade,
    DocumentUnavailable,
    Grade,
    Transcript,
    TranscriptComponent,
)
from sqlalchemy import func, select, update

from api.cache import CacheControl
from api.db.enums import ClassroomRole, CompletedSubjectStatus
from api.db.main import Database, get_sessionmaker
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    Subject,
    User,
    UserCompletedSubject,
)
from api.modules.me.transcript_sync import (
    resolve_transcript,
    sync_transcript,
    sync_transcript_with_grades,
)
from api.sigaa import SigaaConnection
from api.sync import Context, Sync
from api.sync.worker import run_jobs

from .helpers import ANTIGA, ATUAL, CREDENCIAIS

HISTORICO = Transcript(curriculum_code="100/1", valid_from="2020.1", components=())


def test_falha_do_pdf_repete_apenas_o_passo_do_historico(logado, stub_sigaa, fila):
    read = stub_sigaa.documents.get_transcript
    read.side_effect = [ConnectError("Falha ao baixar histórico."), HISTORICO]

    assert logado.post("/auth/sigaa/refresh").status_code == 204

    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
        ("sync_transcript",),
    ]
    assert read.await_count == 2
    stub_sigaa.classrooms.list_grades.assert_awaited_once()


def test_historico_recusado_pelo_sigaa_nao_retenta_em_segundo_plano(
    logado, stub_sigaa, fila
):
    read = stub_sigaa.documents.get_transcript
    read.side_effect = DocumentUnavailable(
        "Não é possível emitir o histórico no momento. "
        "Por favor aguarde até o fim do processamento das matrículas."
    )

    assert logado.post("/auth/sigaa/refresh").status_code == 204

    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
    ]
    assert read.await_count == 1

    fila.jobs.clear()
    read.reset_mock()
    read.side_effect = DocumentUnavailable("Serviço temporariamente indisponível.")
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    assert read.await_count == 2


def test_conflito_de_mencoes_com_historico_bloqueado_no_processamento_nao_retenta(
    logado, stub_sigaa, fila
):
    stub_sigaa.classrooms.list_grades.return_value = [
        ClassroomGrade(
            subject_code="FGA0146",
            semester="2026.2",
            grade=None,
            conflicting_grades=frozenset({Grade.MS, Grade.SS}),
        )
    ]
    read = stub_sigaa.documents.get_transcript
    read.side_effect = DocumentUnavailable(
        "Não é possível emitir o histórico no momento. "
        "Por favor aguarde até o fim do processamento das matrículas."
    )

    assert logado.post("/auth/sigaa/refresh").status_code == 204
    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
    ]
    assert stub_sigaa.classrooms.list_grades.await_count == 1

    fila.jobs.clear()
    stub_sigaa.classrooms.list_grades.reset_mock()
    read.reset_mock()
    read.side_effect = DocumentUnavailable("Serviço temporariamente indisponível.")
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
        ("sync_account", "sync_transcript"),
    ]
    assert stub_sigaa.classrooms.list_grades.await_count == 2


def test_falha_nas_mencoes_nao_atrasa_primeiro_historico(logado, stub_sigaa, fila):
    grades = stub_sigaa.classrooms.list_grades
    grades.side_effect = [ConnectError("Falha ao consultar menções."), []]
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = HISTORICO

    assert logado.post("/auth/sigaa/refresh").status_code == 204

    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
        ("sync_account",),
    ]
    read.assert_awaited_once_with("251000000")
    assert grades.await_count == 2


def _preparar_turmas(client, logado, stub_sigaa, database, *, aulas):
    stub_sigaa.classrooms.list_classrooms.return_value = aulas
    stub_sigaa.classrooms.list_grades.return_value = []
    assert logado.get("/classrooms").status_code == 200
    with database.begin() as session:
        session.execute(
            update(User).values(transcript_synced_at=None, grades_synced_at=None)
        )
    return Database(client.app.dependency_overrides[get_sessionmaker]())


def test_sync_transcript_com_flag_preenche_apenas_mencoes_ausentes(
    client, logado, stub_sigaa, database
):
    repetida = ATUAL.model_copy(
        update={"id": "CCC", "semester": "2025.2", "current": False}
    )
    cump_turma = ATUAL.model_copy(
        update={
            "id": "DDD",
            "semester": "2025.1",
            "current": False,
            "subject": ATUAL.subject.model_copy(update={"code": "FGA0200"}),
        }
    )
    monitor_turma = ATUAL.model_copy(
        update={
            "id": "EEE",
            "semester": "2025.1",
            "current": False,
            "subject": ATUAL.subject.model_copy(update={"code": "FGA0201"}),
        }
    )
    db = _preparar_turmas(
        client,
        logado,
        stub_sigaa,
        database,
        aulas=[ATUAL, ANTIGA, repetida, cump_turma, monitor_turma],
    )
    with database.begin() as session:
        user = session.scalar(select(User).where(User.registration == "251000000"))
        session.execute(
            update(ClassroomParticipant)
            .where(ClassroomParticipant.front_end_id == "BBB")
            .values(grade=Grade.SS)
        )
        session.execute(
            update(ClassroomParticipant)
            .where(ClassroomParticipant.front_end_id == "EEE")
            .values(role=ClassroomRole.MONITOR)
        )
        session.add(Subject(code="FGA0202", name="Sombra"))
        shadow = Classroom(subject_code="FGA0202", number="01", semester="2025.1")
        session.add(shadow)
        session.flush()
        session.add(
            ClassroomParticipant(
                user_id=user.id,
                classroom_id=shadow.id,
                role=ClassroomRole.ALUNO,
                front_end_id=None,
            )
        )
        total_turmas = session.scalar(select(func.count(Classroom.id)))

    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(
                code="FGA0146", status="REP", grade="MI", semester="2025.2"
            ),
            TranscriptComponent(
                code="FGA0146", status="APR", grade="MS", semester="2026.2"
            ),
            TranscriptComponent(
                code="FGA0158", status="APR", grade="MM", semester="2025.2"
            ),
            TranscriptComponent(
                code="FGA0200", status="CUMP", grade="SS", semester="2025.1"
            ),
            TranscriptComponent(
                code="FGA0201", status="APR", grade="SS", semester="2025.1"
            ),
            TranscriptComponent(
                code="FGA0202", status="APR", grade="SS", semester="2025.1"
            ),
            TranscriptComponent(
                code="FGA9999", status="APR", grade="SS", semester="2025.1"
            ),
        ),
    )

    async def rodar(*, sync_grades: bool) -> None:
        connection = SigaaConnection(CREDENCIAIS)
        try:
            sync = Sync(db, connection)
            await sync_transcript(
                Context(await connection.client(), sync, None, refresh=True),
                sync_grades=sync_grades,
            )
        finally:
            await connection.aclose()

    # Padrão desativado não altera menções nem `grades_synced_at`.
    client.portal.call(lambda: rodar(sync_grades=False))
    with database() as session:
        user = session.scalar(select(User).where(User.registration == "251000000"))
        assert user.grades_synced_at is None
        assert {
            row.front_end_id: row.grade
            for row in session.scalars(select(ClassroomParticipant))
        } == {
            "AAA": None,
            "BBB": Grade.SS,
            "CCC": None,
            "DDD": None,
            "EEE": None,
            None: None,
        }

    # Com a flag, preenche apenas vínculos de aluno sem menção (mesmo sem CUMP/DISP).
    read.return_value = read.return_value.model_copy(
        update={
            "components": tuple(
                item for item in read.return_value.components if item.status != "CUMP"
            )
            + (
                TranscriptComponent(
                    code="FGA0200", status="TRANC", grade="SR", semester="2025.1"
                ),
            )
        }
    )
    grades_stamp = datetime.now(UTC) - timedelta(days=2)
    with database.begin() as session:
        session.execute(update(User).values(grades_synced_at=grades_stamp))

    client.portal.call(lambda: rodar(sync_grades=True))
    with database() as session:
        user = session.scalar(select(User).where(User.registration == "251000000"))
        assert user.grades_synced_at == grades_stamp
        assert session.scalar(select(func.count(Classroom.id))) == total_turmas
        assert {
            row.front_end_id: row.grade
            for row in session.scalars(select(ClassroomParticipant))
        } == {
            "AAA": Grade.MS,
            "BBB": Grade.SS,
            "CCC": Grade.MI,
            "DDD": None,
            "EEE": None,
            None: None,
        }

    # Mesmo com CUMP com menção na mesma turma, a menção da turma não é preenchida.
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(
                code="FGA0200", status="CUMP", grade="SS", semester="2025.1"
            ),
        ),
    )
    client.portal.call(lambda: rodar(sync_grades=True))
    with database() as session:
        user = session.scalar(select(User).where(User.registration == "251000000"))
        completed = session.get(UserCompletedSubject, (user.id, "FGA0200"))
        assert (completed.status, completed.grade) == (
            CompletedSubjectStatus.CUMP,
            Grade.SS,
        )
        assert (
            session.scalar(
                select(ClassroomParticipant.grade).where(
                    ClassroomParticipant.front_end_id == "DDD"
                )
            )
            is None
        )

    # `list_grades` continua soberano e pode sobrescrever menção vinda do histórico.
    stub_sigaa.classrooms.list_grades.return_value = [
        ClassroomGrade(subject_code="FGA0146", semester="2026.2", grade=Grade.SS)
    ]
    assert logado.post("/auth/sigaa/refresh").status_code == 204
    with database() as session:
        assert (
            session.scalar(
                select(ClassroomParticipant.grade).where(
                    ClassroomParticipant.front_end_id == "AAA"
                )
            )
            == Grade.SS
        )


def test_resolve_transcript_com_flag_agenda_e_executa_no_worker(
    client, logado, stub_sigaa, database
):
    db = _preparar_turmas(client, logado, stub_sigaa, database, aulas=[ANTIGA])
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = Transcript(
        curriculum_code="100/1",
        valid_from="2020.1",
        components=(
            TranscriptComponent(
                code="FGA0158", status="APR", grade="MS", semester="2025.2"
            ),
        ),
    )

    async def agendar_e_executar():
        connection = SigaaConnection(CREDENCIAIS)
        try:
            cache = CacheControl.parse(None)
            sync = Sync(db, connection, cache)
            user = await db.read(
                lambda session: session.scalar(
                    select(User).where(User.registration == "251000000")
                )
            )
            await resolve_transcript(sync, user, profile_cache=cache, sync_grades=True)
            jobs = sync.jobs()
        finally:
            await connection.aclose()
        await run_jobs(db, tuple(jobs))
        return jobs

    jobs = client.portal.call(agendar_e_executar)
    assert [tuple(step.task for step in job.steps) for job in jobs] == [
        (sync_transcript_with_grades.__name__,)
    ]
    with database() as session:
        row = session.scalar(
            select(ClassroomParticipant).where(
                ClassroomParticipant.front_end_id == "BBB"
            )
        )
        user = session.scalar(select(User).where(User.registration == "251000000"))
        assert row.grade == Grade.MS
        assert user.grades_synced_at is None
