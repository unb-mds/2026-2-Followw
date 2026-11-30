from datetime import UTC, datetime

from sigaa_client import UserProfile
from sqlalchemy import ColumnElement, delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.courses import course_ids
from api.db.enums import UserLevel
from api.db.main import Database
from api.db.models import (
    ClassroomParticipant,
    Course,
    OAuthClient,
    OAuthGrant,
    User,
    UserDataDeletion,
)
from api.modules.me.transcript import TranscriptRepository
from api.modules.public_courses.repository import PublicCourseRepository
from api.modules.recommendations.ranking import CurriculumInfo, select_curriculum

MAX_PROFILE_BIO_LENGTH = 1024


class AccountDataExpired(Exception):
    """Uma exclusão tornou a sessão ou operação anterior obsoleta."""


def _matches_registration(registration: str) -> ColumnElement[bool]:
    return or_(User.registration == registration, User.old_registration == registration)


def account_database(db: Database, registration: str, started_at: datetime) -> Database:
    async def check(session: AsyncSession) -> None:
        await UserRepository(session).check_account_data(
            registration, started_at, lock=True
        )

    return db.with_write_guard(check)


def _normalize_bio(bio: str | None) -> str | None:
    return bio and bio.replace("\r\n", "\n")[:MAX_PROFILE_BIO_LENGTH]


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_registration(
        self, registration: str, *, for_update: bool = False
    ) -> User | None:
        statement = select(User).where(_matches_registration(registration))
        if for_update:
            # FOR NO KEY UPDATE: não barra as FKs que outros syncs gravam para ele.
            statement = statement.with_for_update(of=User, key_share=True)
        return await self._session.scalar(statement)

    async def check_account_data(
        self, registration: str, started_at: datetime, *, lock: bool = False
    ) -> datetime | None:
        user = select(User.id).where(_matches_registration(registration))
        marker = select(UserDataDeletion.deleted_at)
        if lock:
            user_id = await self._session.scalar(
                user.with_for_update(of=User, key_share=True)
            )
            if user_id is None:
                return None
            # Leia após obter a trava para ver exclusões que já estavam em curso.
            marker = marker.where(UserDataDeletion.user_id == user_id)
        else:
            marker = marker.where(UserDataDeletion.user_id.in_(user))
        deleted_at = await self._session.scalar(marker)
        if deleted_at is not None and deleted_at >= started_at:
            raise AccountDataExpired()
        return deleted_at

    async def register(self, registration: str) -> None:
        user = await self.get_by_registration(registration)
        now = datetime.now(UTC)
        if user is None:
            self._session.add(
                User(registration=registration, name="", registered_at=now)
            )
        else:
            await self._session.execute(
                update(User)
                .where(User.id == user.id, User.registered_at.is_(None))
                .values(registered_at=now)
            )
        await self._session.flush()

    async def save_profile(
        self,
        profile: UserProfile,
        synced_at: datetime,
        login: str | None = None,
    ) -> User:
        """Grava o perfil na conta do `login`, assumindo o usuário sombra da matrícula."""
        login = login or profile.registration
        account = await self.get_by_registration(login, for_update=True)
        if (
            account is not None
            and account.profile_synced_at
            and account.profile_synced_at > synced_at
        ):
            return account
        user = await self._session.scalar(
            select(User).where(User.registration == profile.registration)
        )
        if account is not None and account is not user:
            if user is not None:
                await self._absorb(account, user)
            user = account
        if user is None:
            user = User()
            self._session.add(user)

        changed_registration = user.registration != profile.registration
        user.registration = profile.registration
        if login != profile.registration:
            user.old_registration = login
        user.name = profile.name
        if profile.photo is not None or profile.photo_absence_confirmed:
            user.photo = profile.photo
        user.email = profile.email or user.email
        user.bio = _normalize_bio(profile.bio)
        pair = (profile.course, profile.unit)
        shift = profile.shift.value if profile.shift else None
        course_id = (await course_ids(self._session, [pair], shift)).get(pair)
        changed_enrollment = changed_registration or course_id != user.course_id
        if changed_enrollment:
            user.curriculum_id = None
            user.transcript_synced_at = None
        user.course_id = course_id
        user.entry_semester = profile.entry_semester
        user.integralization = profile.integralization
        user.workload = profile.workload.model_dump() if profile.workload else None
        user.ira = profile.ira
        user.mp = profile.mp
        user.level = UserLevel(profile.level.value)
        user.profile_synced_at = synced_at
        await self._infer_curriculum(user)
        await self._session.flush()
        if changed_enrollment:
            await TranscriptRepository(self._session).clear(user.id)

        return user

    async def save_cached_profile_edit(
        self,
        registration: str,
        confirmed_at: datetime,
        *,
        photo: str | None,
        bio: str | None,
        update_photo: bool,
        update_bio: bool,
    ) -> User | None:
        user = await self.get_by_registration(registration, for_update=True)
        if user is None or user.profile_synced_at is None:
            return None
        if user.profile_synced_at <= confirmed_at:
            if update_photo:
                user.photo = photo
            if update_bio:
                user.bio = _normalize_bio(bio)
            user.profile_synced_at = confirmed_at
        return user

    async def get_settings(self, registration: str) -> dict[str, object]:
        user = await self.get_by_registration(registration)
        if user is None or not user.settings:
            return {}
        return dict(user.settings)

    async def update_settings(
        self, registration: str, patch: dict[str, object]
    ) -> dict[str, object]:
        user = await self.get_by_registration(registration)
        if user is None:
            user = User(registration=registration, name="", settings={})
            self._session.add(user)
        current = dict(user.settings or {})
        current.update(patch)
        user.settings = current
        await self._session.flush()
        return user.settings

    async def _absorb(self, account: User, shadow: User) -> None:
        """Passa para a conta as turmas e contatos do usuário sombra, que é apagado."""
        listed = select(ClassroomParticipant.classroom_id).where(
            ClassroomParticipant.user_id == shadow.id,
            ClassroomParticipant.member.is_(True),
        )
        await self._session.execute(
            update(ClassroomParticipant)
            .where(
                ClassroomParticipant.user_id == account.id,
                ClassroomParticipant.classroom_id.in_(listed),
            )
            .values(member=True)
            .execution_options(synchronize_session=False)
        )
        taken = select(ClassroomParticipant.classroom_id).where(
            ClassroomParticipant.user_id == account.id
        )
        await self._session.execute(
            update(ClassroomParticipant)
            .where(
                ClassroomParticipant.user_id == shadow.id,
                ClassroomParticipant.classroom_id.not_in(taken),
            )
            .values(user_id=account.id)
            .execution_options(synchronize_session=False)
        )
        for model, column in ((OAuthClient, "owner_id"), (OAuthGrant, "user_id")):
            await self._session.execute(
                update(model)
                .where(getattr(model, column) == shadow.id)
                .values({column: account.id})
                .execution_options(synchronize_session=False)
            )
        email, photo = shadow.email, shadow.photo
        await self._session.execute(delete(User).where(User.id == shadow.id))
        await self._session.flush()
        account.email = account.email or email
        account.photo = account.photo or photo

    async def _infer_curriculum(self, user: User) -> None:
        """Define a matriz pelo semestre de entrada, só enquanto ela ainda não existe."""
        if (
            user.curriculum_id is not None
            or user.course_id is None
            or user.entry_semester is None
        ):
            return
        course = await self._session.get(Course, user.course_id)
        assert course is not None
        options = [
            CurriculumInfo.model_validate(c)
            for c in await PublicCourseRepository(self._session).list_curricula(
                user.course_id
            )
        ]
        selected = select_curriculum(options, user.entry_semester, course.shift)
        user.curriculum_id = selected.id if selected else None
