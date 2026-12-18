from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.main import Database
from api.modules.badges.repository import BadgeRepository
from api.modules.badges.service import OwnedBadge, owned_badge
from api.modules.me.repository import UserRepository

DisplayName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)
]


class FollowwProfile(BaseModel):
    """O perfil que existe só no Followw: nome de exibição e emblemas."""

    model_config = ConfigDict(populate_by_name=True)

    display_name: str | None = Field(default=None, alias="displayName")
    show_badges: bool = Field(default=True, alias="showBadges")
    badges: list[OwnedBadge] = []


class FollowwProfilePatch(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    display_name: DisplayName | None = Field(default=None, alias="displayName")
    show_badges: bool = Field(
        default=True,
        alias="showBadges",
        json_schema_extra=lambda schema: schema.pop("default", None),
    )


async def read_followw_profile(db: Database, registration: str) -> FollowwProfile:
    return await db.read(lambda session: _profile(session, registration))


async def save_followw_profile(
    db: Database, registration: str, patch: FollowwProfilePatch
) -> FollowwProfile:
    data = patch.model_dump(by_alias=True, exclude_unset=True)

    async def write(session: AsyncSession) -> FollowwProfile:
        # O sync do perfil pode criar o usuário ao mesmo tempo: a retentativa vira update.
        await UserRepository(session).update_settings(registration, data)
        return await _profile(session, registration)

    return await db.write(write)


async def _profile(session: AsyncSession, registration: str) -> FollowwProfile:
    user = await UserRepository(session).get_by_registration(registration)
    if user is None:
        return FollowwProfile()
    badges = await BadgeRepository(session).owned(user.id)
    settings = user.settings or {}
    return FollowwProfile(
        display_name=settings.get("displayName"),
        show_badges=settings.get("showBadges", True),
        badges=[owned_badge(badge) for badge in badges],
    )
