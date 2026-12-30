import datetime as dt
from collections import defaultdict
from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from sigaa_client import FrequencyStatus, Grade
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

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
    Subject,
    TranscriptApproval,
    User,
    UserCompletedSubject,
    UserDataDeletion,
)
from api.modules.badges.repository import BadgeRepository
from api.modules.me.repository import UserRepository
from api.modules.oauth.clients import OAuthClientView, owned_clients, user_grants


class _ExportModel(BaseModel):
    model_config = ConfigDict(frozen=True, from_attributes=True)


class ExportedUnit(_ExportModel):
    code: str | None
    name: str


class ExportedCourse(_ExportModel):
    name: str
    shift: str
    degree: str | None
    modality: str | None
    unit: ExportedUnit


class ExportedCurriculum(_ExportModel):
    code: str
    valid_from: str
    matrix: str
    track: str | None


class ExportedSyncTimestamps(_ExportModel):
    profile: datetime | None
    classrooms: datetime | None
    grades: datetime | None
    dashboard: datetime | None
    transcript: datetime | None


class ExportedProfile(_ExportModel):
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
    status: str | None
    registered_at: datetime | None
    settings: dict[str, object]
    synced_at: ExportedSyncTimestamps
    created_at: datetime
    updated_at: datetime


class ExportedAttendance(_ExportModel):
    occurred_on: dt.date
    start_time: dt.time | None
    end_time: dt.time | None
    scheduled: bool
    status: LessonStatus
    marked: bool
    absences: int | None


class ExportedClassroom(_ExportModel):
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


class ExportedTranscriptApproval(_ExportModel):
    subject_code: str
    semester: str | None
    hours: int | None


class ExportedCompletedSubject(_ExportModel):
    subject_code: str
    status: CompletedSubjectStatus
    grade: Grade | None


class ExportedTranscript(_ExportModel):
    approvals: list[ExportedTranscriptApproval]
    completed_subjects: list[ExportedCompletedSubject]


class ExportedBadge(_ExportModel):
    key: str
    name: str
    description: str
    source: str
    claimed_at: datetime


class ExportedOAuthGrant(_ExportModel):
    client_id: str
    client_name: str
    scopes: list[str]
    last_access_at: datetime
    confidential: bool
    expires_at: datetime
    created_at: datetime


class AccountDataExport(_ExportModel):
    """Cópia completa dos dados pessoais armazenados pelo Followw no servidor."""

    exported_at: datetime
    profile: ExportedProfile
    classrooms: list[ExportedClassroom]
    transcript: ExportedTranscript
    badges: list[ExportedBadge]
    oauth_grants: list[ExportedOAuthGrant]
    oauth_clients: list[OAuthClientView]
    last_deletion_at: datetime | None
    last_deletion_reason: str | None
    last_deletion_comment: str | None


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

    badges = await BadgeRepository(session).owned(user.id)
    grants = await session.execute(user_grants(user.id))
    deletion = await session.get(UserDataDeletion, user.id)
    return AccountDataExport(
        exported_at=datetime.now(UTC),
        profile=_export_profile(user),
        classrooms=await _classrooms(session, user.id),
        transcript=await _transcript(session, user.id),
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
        oauth_grants=[ExportedOAuthGrant.model_validate(row) for row in grants],
        oauth_clients=await owned_clients(session, user.id),
        last_deletion_at=deletion.deleted_at if deletion else None,
        last_deletion_reason=deletion.reason if deletion else None,
        last_deletion_comment=deletion.comment if deletion else None,
    )


async def _classrooms(session: AsyncSession, user_id: UUID) -> list[ExportedClassroom]:
    link = ClassroomParticipant
    result = await session.execute(
        select(
            link.id,
            Classroom.subject_code,
            Subject.name.label("subject_name"),
            Classroom.number,
            Classroom.semester,
            link.role,
            link.status,
            link.locked_at,
            link.grade,
            link.current,
            link.member,
            link.frequency_status,
            link.frequency_synced_at,
        )
        .select_from(link)
        .join(link.classroom)
        .join(Classroom.subject)
        .where(link.user_id == user_id)
        .order_by(Classroom.semester.desc(), Classroom.subject_code, Classroom.number)
    )
    rows = result.mappings().all()
    if not rows:
        return []

    attendance = await session.execute(
        select(
            LessonAttendance.classroom_participant_id,
            Lesson.occurred_on,
            Lesson.start_time,
            Lesson.end_time,
            Lesson.scheduled,
            LessonAttendance.status,
            LessonAttendance.marked,
            LessonAttendance.absences,
        )
        .join(Lesson, LessonAttendance.lesson_id == Lesson.id)
        .where(
            LessonAttendance.classroom_participant_id.in_([row["id"] for row in rows])
        )
        .order_by(Lesson.occurred_on, Lesson.start_time)
    )
    by_link: dict[UUID, list[ExportedAttendance]] = defaultdict(list)
    for item in attendance:
        by_link[item.classroom_participant_id].append(
            ExportedAttendance.model_validate(item)
        )

    return [ExportedClassroom(**row, attendances=by_link[row["id"]]) for row in rows]


async def _transcript(session: AsyncSession, user_id: UUID) -> ExportedTranscript:
    approvals = await session.scalars(
        select(TranscriptApproval)
        .where(TranscriptApproval.user_id == user_id)
        .order_by(TranscriptApproval.semester.desc(), TranscriptApproval.subject_code)
    )
    completed = await session.scalars(
        select(UserCompletedSubject)
        .where(UserCompletedSubject.user_id == user_id)
        .order_by(UserCompletedSubject.subject_code)
    )
    return ExportedTranscript(
        approvals=[ExportedTranscriptApproval.model_validate(row) for row in approvals],
        completed_subjects=[
            ExportedCompletedSubject.model_validate(row) for row in completed
        ],
    )


def _export_profile(user: User) -> ExportedProfile:
    return ExportedProfile(
        name=user.name,
        registration=user.registration,
        old_registration=user.old_registration,
        photo=user.photo,
        email=user.email,
        bio=user.bio,
        course=ExportedCourse.model_validate(user.course) if user.course else None,
        curriculum=ExportedCurriculum.model_validate(user.curriculum)
        if user.curriculum
        else None,
        entry_semester=user.entry_semester,
        integralization=user.integralization,
        workload=dict(user.workload) if user.workload is not None else None,
        ira=user.ira,
        mp=user.mp,
        level=user.level,
        status=user.status,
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
