from datetime import UTC, datetime
from uuid import UUID

from sigaa_client import UserProfile
from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.courses import course_ids
from api.db.enums import UserLevel
from api.db.main import Database
from api.db.models import (
    ClassroomParticipant,
    OAuthClient,
    OAuthGrant,
    User,
    UserBadge,
)
from api.modules.me.transcript import TranscriptRepository

MAX_PROFILE_BIO_LENGTH = 1024
_STRICTO_LEVELS = frozenset(
    (UserLevel.MESTRADO, UserLevel.DOUTORADO, UserLevel.STRICTO_SENSU)
)


def _normalize_bio(bio: str | None) -> str | None:
    return bio and bio.replace("\r\n", "\n")[:MAX_PROFILE_BIO_LENGTH]


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_registration(
        self, registration: str, *, for_update: bool = False
    ) -> User | None:
        statement = select(User).where(
            or_(
                User.registration == registration,
                User.old_registration == registration,
            )
        )
        if for_update:
            # FOR NO KEY UPDATE: não barra as FKs que outros syncs gravam para ele.
            statement = statement.with_for_update(of=User, key_share=True)
        return await self._session.scalar(statement)

    async def register(self, registration: str) -> UUID | None:
        """Devolve o id do usuário só quando este é o seu primeiro registro."""
        user = await self.get_by_registration(registration)
        now = datetime.now(UTC)
        if user is None:
            user = User(registration=registration, name="", registered_at=now)
            self._session.add(user)
            await self._session.flush()
            return user.id
        return await self._session.scalar(
            update(User)
            .where(User.id == user.id, User.registered_at.is_(None))
            .values(registered_at=now)
            .returning(User.id)
        )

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
        level = UserLevel(profile.level.value)
        same_enrollment = not changed_registration and user.level == level
        # O PDF decide entre homônimos sem descartar o histórico antes da leitura.
        keep_course = same_enrollment and (
            user.curriculum_id is not None or user.transcript_synced_at is not None
        )
        course_id = (
            await course_ids(
                self._session,
                [pair],
                shift,
                profile.degree,
                modality=profile.modality,
                preferred_id=user.course_id if keep_course else None,
                confirmed=user.curriculum_id is not None,
            )
        ).get(pair)
        if same_enrollment and level in _STRICTO_LEVELS and profile.course is None:
            course_id = user.course_id
        changed_enrollment = not same_enrollment or course_id != user.course_id
        if changed_enrollment:
            user.curriculum_id = None
            user.transcript_synced_at = None
        user.course_id = course_id
        user.entry_semester = profile.entry_semester
        user.integralization = profile.integralization
        user.workload = profile.workload.model_dump() if profile.workload else None
        user.ira = profile.ira
        user.mp = profile.mp
        user.level = level
        user.status = profile.status
        user.profile_synced_at = synced_at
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
        taken_badges = select(UserBadge.badge_key).where(
            UserBadge.user_id == account.id
        )
        await self._session.execute(
            update(UserBadge)
            .where(
                UserBadge.user_id == shadow.id,
                UserBadge.badge_key.not_in(taken_badges),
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


async def current_registration(db: Database, registration: str) -> str:
    """Matrícula atual do discente no SIGAA (quem trocou de curso loga com a antiga)."""
    user = await db.read(
        lambda session: UserRepository(session).get_by_registration(registration)
    )
    return (user.registration if user else None) or registration
