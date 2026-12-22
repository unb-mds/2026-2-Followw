import datetime as dt
import json
from datetime import UTC, datetime

from pydantic import SecretStr
from sigaa_client import Credentials, FrequencyStatus, Grade

from api.db.enums import (
    ClassroomRole,
    ClassroomStatus,
    CompletedSubjectStatus,
    LessonStatus,
    UserLevel,
)
from api.db.models import (
    Badge,
    Classroom,
    ClassroomParticipant,
    Course,
    Curriculum,
    Lesson,
    LessonAttendance,
    OAuthClient,
    OAuthGrant,
    Subject,
    TranscriptApproval,
    Unit,
    User,
    UserBadge,
    UserCompletedSubject,
    UserDataDeletion,
)

from .helpers import CREDENCIAIS


def test_exportar_dados_exige_sessao_web(api, cookies):
    assert api.get("/me/data").status_code == 401

    api.cookies.update(cookies(refresh=CREDENCIAIS))
    response = api.get("/me/data", headers={"Authorization": "Bearer token-oauth"})
    assert response.status_code == 401


def test_exportar_dados_retorna_404_quando_usuario_nao_existe(client, cookies):
    client.cookies.update(cookies(refresh=CREDENCIAIS))

    response = client.get("/me/data")

    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"


def test_exportar_dados_retorna_todos_os_dados_pessoais_sem_campos_sensiveis(
    client, cookies, database
):
    synced_at = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
    locked_at = datetime(2026, 11, 1, 8, 30, tzinfo=UTC)
    claimed_at = datetime(2026, 12, 5, 10, 0, tzinfo=UTC)
    expires_at = datetime(2027, 1, 1, 0, 0, tzinfo=UTC)
    deleted_at = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)

    with database.begin() as session:
        unit = Unit(id=10, code="CIC", name="Departamento de Ciência da Computação")
        course = Course(
            id=20,
            sigaa_id=200,
            name="ENGENHARIA DE SOFTWARE",
            shift="DIURNO",
            degree="Bacharelado",
            modality="Presencial",
            unit=unit,
        )
        curriculum = Curriculum(
            course=course,
            sigaa_id=300,
            code="6360/2",
            valid_from="2020.1",
            created_year=2020,
            active=True,
            shift="DIURNO",
            matrix="ENGENHARIA DE SOFTWARE - DIURNO",
            track=None,
        )
        user = User(
            name="Ana Estudante",
            registration=CREDENCIAIS.registration,
            old_registration="241000000",
            photo="https://sigaa.unb.br/foto.jpg",
            email="ana@unb.br",
            bio="Estudante de ES.",
            course=course,
            curriculum=curriculum,
            entry_semester="2025.1",
            integralization=40,
            workload={"total": 3525, "pending_mandatory": 2000},
            ira=4.25,
            mp=4.5,
            level=UserLevel.GRADUACAO,
            registered_at=synced_at,
            profile_synced_at=synced_at,
            classrooms_synced_at=synced_at,
            grades_synced_at=synced_at,
            dashboard_synced_at=synced_at,
            transcript_synced_at=synced_at,
            settings={"displayName": "Ana", "showBadges": True},
        )
        other_user = User(
            name="Outro Aluno",
            registration="251999999",
            email="outro@unb.br",
        )
        subject = Subject(code="FGA0158", name="Orientação a Objetos", hours=60)
        classroom = Classroom(
            subject=subject,
            number="01",
            semester="2026.2",
        )
        session.add_all(
            [unit, course, curriculum, user, other_user, subject, classroom]
        )
        session.flush()

        own_link = ClassroomParticipant(
            user_id=user.id,
            classroom_id=classroom.id,
            role=ClassroomRole.ALUNO,
            status=ClassroomStatus.CONCLUIDO,
            locked_at=locked_at,
            grade=Grade.SS,
            front_end_id="SEGREDO_FRONT_END_ID",
            current=True,
            member=True,
            frequency_synced_at=synced_at,
            frequency_status=FrequencyStatus.REGISTRADA,
        )
        other_link = ClassroomParticipant(
            user_id=other_user.id,
            classroom_id=classroom.id,
            role=ClassroomRole.ALUNO,
            status=ClassroomStatus.CURSANDO,
            grade=Grade.II,
            front_end_id="OUTRO_FRONT_END_ID",
            current=True,
            member=True,
        )
        lesson = Lesson(
            classroom_id=classroom.id,
            occurred_on=dt.date(2026, 9, 10),
            start_time=dt.time(10, 0),
            end_time=dt.time(11, 50),
            scheduled=True,
        )
        session.add_all([own_link, other_link, lesson])
        session.flush()

        session.add_all(
            [
                LessonAttendance(
                    classroom_participant_id=own_link.id,
                    lesson_id=lesson.id,
                    status=LessonStatus.PRESENTE,
                    marked=False,
                    absences=0,
                ),
                LessonAttendance(
                    classroom_participant_id=other_link.id,
                    lesson_id=lesson.id,
                    status=LessonStatus.FALTA,
                    marked=True,
                    absences=2,
                ),
                TranscriptApproval(
                    user_id=user.id,
                    subject_code="FGA0158",
                    semester="2026.2",
                    hours=60,
                ),
                UserCompletedSubject(
                    user_id=user.id,
                    subject_code="FGA0158",
                    status=CompletedSubjectStatus.CUMP,
                    grade=Grade.MS,
                ),
                Badge(
                    key="wrapped-2026",
                    name="Wrapped 2026",
                    description="Participou do Wrapped",
                    image_path="/badges/wrapped.svg",
                    icon_path="/badges/wrapped-icon.svg",
                ),
                UserBadge(
                    user_id=user.id,
                    badge_key="wrapped-2026",
                    source="wrapped-2026",
                    created_at=claimed_at,
                ),
                OAuthClient(
                    client_id="app-da-ana",
                    owner_id=user.id,
                    name="App da Ana",
                    description="Meu app",
                    homepage_url="https://ana.example.com",
                    confidential=True,
                    redirect_uris=["https://ana.example.com/callback"],
                    secret_salt=b"salt-secreto-client",
                    secret_hash=b"hash-secreto-client",
                ),
                OAuthClient(
                    client_id="app-terceiro",
                    owner_id=other_user.id,
                    name="App de Terceiro",
                    description="Outro app",
                    homepage_url="https://terceiro.example.com",
                    confidential=False,
                    redirect_uris=["https://terceiro.example.com/cb"],
                ),
                UserDataDeletion(user_id=user.id, deleted_at=deleted_at),
            ]
        )
        session.flush()
        session.add(
            OAuthGrant(
                user_id=user.id,
                client_id="app-terceiro",
                confidential=False,
                scopes=["profile:read", "grades:read"],
                salt=b"salt-secreto-grant",
                expires_at=expires_at,
                key_thumbprint="thumbprint-secreto",
            )
        )

    # Também funciona quando o cookie usa a matrícula antiga (old_registration).
    old_credentials = Credentials(
        registration="241000000", password=SecretStr("senha123")
    )
    client.cookies.update(cookies(refresh=old_credentials))

    response = client.get("/me/data")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"

    body = response.json()
    raw = json.dumps(body)

    # Nenhum campo sensível ou dado de outro usuário pode vazar.
    for forbidden in (
        "front_end_id",
        "SEGREDO_FRONT_END_ID",
        "secret_hash",
        "secret_salt",
        "salt",
        "key_thumbprint",
        "thumbprint-secreto",
        "Outro Aluno",
        "251999999",
    ):
        assert forbidden not in raw

    assert body["exported_at"]
    assert body["profile"]["name"] == "Ana Estudante"
    assert body["profile"]["registration"] == CREDENCIAIS.registration
    assert body["profile"]["old_registration"] == "241000000"
    assert body["profile"]["course"] == {
        "name": "ENGENHARIA DE SOFTWARE",
        "shift": "DIURNO",
        "degree": "Bacharelado",
        "modality": "Presencial",
        "unit": {"code": "CIC", "name": "Departamento de Ciência da Computação"},
    }
    assert body["profile"]["curriculum"] == {
        "code": "6360/2",
        "valid_from": "2020.1",
        "matrix": "ENGENHARIA DE SOFTWARE - DIURNO",
        "track": None,
    }
    assert body["profile"]["settings"] == {"displayName": "Ana", "showBadges": True}
    assert body["profile"]["ira"] == 4.25
    assert body["profile"]["mp"] == 4.5
    assert body["profile"]["level"] == "Graduação"

    assert len(body["classrooms"]) == 1
    assert body["classrooms"][0] == {
        "subject_code": "FGA0158",
        "subject_name": "Orientação a Objetos",
        "number": "01",
        "semester": "2026.2",
        "role": "aluno",
        "status": "concluido",
        "locked_at": "2026-11-01T08:30:00Z",
        "grade": "SS",
        "current": True,
        "member": True,
        "frequency_status": "registrada",
        "frequency_synced_at": "2026-12-10T12:00:00Z",
        "attendances": [
            {
                "occurred_on": "2026-09-10",
                "start_time": "10:00:00",
                "end_time": "11:50:00",
                "scheduled": True,
                "status": "presente",
                "marked": False,
                "absences": 0,
            }
        ],
    }

    assert body["transcript"] == {
        "approvals": [{"subject_code": "FGA0158", "semester": "2026.2", "hours": 60}],
        "completed_subjects": [
            {"subject_code": "FGA0158", "status": "CUMP", "grade": "MS"}
        ],
    }
    assert body["badges"] == [
        {
            "key": "wrapped-2026",
            "name": "Wrapped 2026",
            "description": "Participou do Wrapped",
            "source": "wrapped-2026",
            "claimed_at": "2026-12-05T10:00:00Z",
        }
    ]
    assert len(body["oauth_grants"]) == 1
    assert body["oauth_grants"][0]["client_id"] == "app-terceiro"
    assert body["oauth_grants"][0]["client_name"] == "App de Terceiro"
    assert body["oauth_grants"][0]["scopes"] == ["profile:read", "grades:read"]
    assert body["oauth_grants"][0]["confidential"] is False
    assert body["oauth_grants"][0]["expires_at"] == "2027-01-01T00:00:00Z"

    assert len(body["oauth_clients"]) == 1
    assert body["oauth_clients"][0]["client_id"] == "app-da-ana"
    assert body["oauth_clients"][0]["name"] == "App da Ana"
    assert body["oauth_clients"][0]["redirect_uris"] == [
        "https://ana.example.com/callback"
    ]

    assert body["last_deletion_at"] == "2026-10-01T09:00:00Z"
