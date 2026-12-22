import datetime as dt
from collections import defaultdict
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict
from sigaa_client import FrequencyStatus, Grade
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from api.db.enums import (
    ClassroomRole,
    ClassroomStatus,
    CompletedSubjectStatus,
    LessonStatus,
    UserLevel,
)
from api.db.main import Database
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    Lesson,
    LessonAttendance,
    OAuthClient,
    OAuthGrant,
    TranscriptApproval,
    User,
    UserBadge,
    UserCompletedSubject,
    UserDataDeletion,
)
from api.modules.me.repository import UserRepository


class ExportedUnit(BaseModel):
    model_config = ConfigDict(frozen=True)

    code: str | None
    name: str


class ExportedCourse(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    shift: str
    degree: str | None
    modality: str | None
    unit: ExportedUnit


class ExportedCurriculum(BaseModel):
    model_config = ConfigDict(frozen=True)

    code: str
    valid_from: str
    matrix: str
    track: str | None


class ExportedSyncTimestamps(BaseModel):
    model_config = ConfigDict(frozen=True)

    profile: datetime | None
    classrooms: datetime | None
    grades: datetime | None
    dashboard: datetime | None
    transcript: datetime | None


class ExportedProfile(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    registration: str | None
    old_registration: str | None
    photo: str | None
    email: str | None
    bio: str | None
    course: ExportedCourse | None
    curriculum: ExportedCurriculum | None
    entry_semester: str | None
    integralization: int | None
    workload: dict[str, int] | None
    ira: float | None
    mp: float | None
    level: UserLevel | None
    registered_at: datetime | None
    settings: dict[str, object]
    synced_at: ExportedSyncTimestamps
    created_at: datetime
    updated_at: datetime


class ExportedAttendance(BaseModel):
    model_config = ConfigDict(frozen=True)

    occurred_on: dt.date
    start_time: dt.time | None
    end_time: dt.time | None
    scheduled: bool
    status: LessonStatus
    marked: bool
    absences: int | None


class ExportedClassroom(BaseModel):
    model_config = ConfigDict(frozen=True)

    subject_code: str
    subject_name: str
    number: str
    semester: str
    role: ClassroomRole
    status: ClassroomStatus | None
    locked_at: datetime | None
    grade: Grade | None
    current: bool
    member: bool
    frequency_status: FrequencyStatus | None
    frequency_synced_at: datetime | None
    attendances: list[ExportedAttendance]


class ExportedTranscriptApproval(BaseModel):
    model_config = ConfigDict(frozen=True)

    subject_code: str
    semester: str | None
    hours: int | None


class ExportedCompletedSubject(BaseModel):
    model_config = ConfigDict(frozen=True)

    subject_code: str
    status: CompletedSubjectStatus
    grade: Grade | None


class ExportedTranscript(BaseModel):
    model_config = ConfigDict(frozen=True)

    approvals: list[ExportedTranscriptApproval]
    completed_subjects: list[ExportedCompletedSubject]


class ExportedBadge(BaseModel):
    model_config = ConfigDict(frozen=True)

    key: str
    name: str
    description: str
    source: str
    claimed_at: datetime


class ExportedOAuthGrant(BaseModel):
    model_config = ConfigDict(frozen=True)

    client_id: str
    client_name: str
    scopes: list[str]
    confidential: bool
    expires_at: datetime
    created_at: datetime


class ExportedOAuthClient(BaseModel):
    model_config = ConfigDict(frozen=True)

    client_id: str
    name: str
    description: str | None
    homepage_url: str | None
    confidential: bool
    redirect_uris: list[str]
    created_at: datetime


class AccountDataExport(BaseModel):
    """Cópia completa dos dados pessoais armazenados pelo Followw no servidor."""

    model_config = ConfigDict(frozen=True)

    exported_at: datetime
    profile: ExportedProfile
    classrooms: list[ExportedClassroom]
    transcript: ExportedTranscript
    badges: list[ExportedBadge]
    oauth_grants: list[ExportedOAuthGrant]
    oauth_clients: list[ExportedOAuthClient]
    last_deletion_at: datetime | None


async def export_account_data(
    db: Database, registration: str
) -> AccountDataExport | None:
    return await db.read(lambda session: _load_export(session, registration))


async def _load_export(
    session: AsyncSession, registration: str
) -> AccountDataExport | None:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return None

    participant_rows = (
        await session.scalars(
            select(ClassroomParticipant)
            .where(ClassroomParticipant.user_id == user.id)
            .join(ClassroomParticipant.classroom)
            .options(
                joinedload(ClassroomParticipant.classroom).joinedload(Classroom.subject)
            )
            .order_by(
                Classroom.semester.desc(),
                Classroom.subject_code.asc(),
                Classroom.number.asc(),
            )
        )
    ).all()

    attendances_by_link: dict[object, list[ExportedAttendance]] = defaultdict(list)
    if participant_rows:
        attendance_rows = (
            await session.execute(
                select(LessonAttendance, Lesson)
                .join(Lesson, LessonAttendance.lesson_id == Lesson.id)
                .where(
                    LessonAttendance.classroom_participant_id.in_(
                        [link.id for link in participant_rows]
                    )
                )
                .order_by(Lesson.occurred_on.asc(), Lesson.start_time.asc())
            )
        ).all()
        for attendance, lesson in attendance_rows:
            attendances_by_link[attendance.classroom_participant_id].append(
                ExportedAttendance(
                    occurred_on=lesson.occurred_on,
                    start_time=lesson.start_time,
                    end_time=lesson.end_time,
                    scheduled=lesson.scheduled,
                    status=attendance.status,
                    marked=attendance.marked,
                    absences=attendance.absences,
                )
            )

    approvals = (
        await session.scalars(
            select(TranscriptApproval)
            .where(TranscriptApproval.user_id == user.id)
            .order_by(
                TranscriptApproval.semester.desc(),
                TranscriptApproval.subject_code.asc(),
            )
        )
    ).all()

    completed = (
        await session.scalars(
            select(UserCompletedSubject)
            .where(UserCompletedSubject.user_id == user.id)
            .order_by(UserCompletedSubject.subject_code.asc())
        )
    ).all()

    badges = (
        await session.scalars(
            select(UserBadge)
            .where(UserBadge.user_id == user.id)
            .order_by(UserBadge.created_at.desc(), UserBadge.badge_key.asc())
        )
    ).all()

    grant_rows = (
        await session.execute(
            select(OAuthGrant, OAuthClient.name)
            .join(OAuthClient, OAuthGrant.client_id == OAuthClient.client_id)
            .where(OAuthGrant.user_id == user.id)
            .order_by(OAuthGrant.created_at.desc(), OAuthGrant.client_id.asc())
        )
    ).all()

    clients = (
        await session.scalars(
            select(OAuthClient)
            .where(OAuthClient.owner_id == user.id)
            .order_by(OAuthClient.created_at.desc(), OAuthClient.client_id.asc())
        )
    ).all()

    deletion = await session.get(UserDataDeletion, user.id)

    return AccountDataExport(
        exported_at=datetime.now(UTC),
        profile=_export_profile(user),
        classrooms=[
            ExportedClassroom(
                subject_code=link.classroom.subject_code,
                subject_name=link.classroom.subject.name,
                number=link.classroom.number,
                semester=link.classroom.semester,
                role=link.role,
                status=link.status,
                locked_at=link.locked_at,
                grade=link.grade,
                current=link.current,
                member=link.member,
                frequency_status=link.frequency_status,
                frequency_synced_at=link.frequency_synced_at,
                attendances=attendances_by_link[link.id],
            )
            for link in participant_rows
        ],
        transcript=ExportedTranscript(
            approvals=[
                ExportedTranscriptApproval(
                    subject_code=item.subject_code,
                    semester=item.semester,
                    hours=item.hours,
                )
                for item in approvals
            ],
            completed_subjects=[
                ExportedCompletedSubject(
                    subject_code=item.subject_code,
                    status=item.status,
                    grade=item.grade,
                )
                for item in completed
            ],
        ),
        badges=[
            ExportedBadge(
                key=item.badge_key,
                name=item.badge.name,
                description=item.badge.description,
                source=item.source,
                claimed_at=item.created_at,
            )
            for item in badges
        ],
        oauth_grants=[
            ExportedOAuthGrant(
                client_id=grant.client_id,
                client_name=client_name,
                scopes=list(grant.scopes),
                confidential=grant.confidential,
                expires_at=grant.expires_at,
                created_at=grant.created_at,
            )
            for grant, client_name in grant_rows
        ],
        oauth_clients=[
            ExportedOAuthClient(
                client_id=item.client_id,
                name=item.name,
                description=item.description,
                homepage_url=item.homepage_url,
                confidential=item.confidential,
                redirect_uris=list(item.redirect_uris),
                created_at=item.created_at,
            )
            for item in clients
        ],
        last_deletion_at=deletion.deleted_at if deletion is not None else None,
    )


def _export_profile(user: User) -> ExportedProfile:
    course = (
        ExportedCourse(
            name=user.course.name,
            shift=user.course.shift,
            degree=user.course.degree,
            modality=user.course.modality,
            unit=ExportedUnit(code=user.course.unit.code, name=user.course.unit.name),
        )
        if user.course is not None
        else None
    )
    curriculum = (
        ExportedCurriculum(
            code=user.curriculum.code,
            valid_from=user.curriculum.valid_from,
            matrix=user.curriculum.matrix,
            track=user.curriculum.track,
        )
        if user.curriculum is not None
        else None
    )
    return ExportedProfile(
        name=user.name,
        registration=user.registration,
        old_registration=user.old_registration,
        photo=user.photo,
        email=user.email,
        bio=user.bio,
        course=course,
        curriculum=curriculum,
        entry_semester=user.entry_semester,
        integralization=user.integralization,
        workload=dict(user.workload) if user.workload is not None else None,
        ira=user.ira,
        mp=user.mp,
        level=user.level,
        registered_at=user.registered_at,
        settings=dict(user.settings or {}),
        synced_at=ExportedSyncTimestamps(
            profile=user.profile_synced_at,
            classrooms=user.classrooms_synced_at,
            grades=user.grades_synced_at,
            dashboard=user.dashboard_synced_at,
            transcript=user.transcript_synced_at,
        ),
        created_at=user.created_at,
        updated_at=user.updated_at,
    )
