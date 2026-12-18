from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from api.core.config import settings
from api.db.models import Badge, UserBadge


class BadgeView(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    key: str
    name: str
    description: str
    image_url: str = Field(alias="imageUrl")
    icon_url: str = Field(alias="iconUrl")
    color: str | None = None


class OwnedBadge(BadgeView):
    claimed_at: datetime = Field(alias="claimedAt")


def badge_image_url(path: str) -> str:
    return f"{settings.cdn_url.rstrip('/')}/{path.lstrip('/')}"


def badge_view(badge: Badge) -> BadgeView:
    return BadgeView(
        key=badge.key,
        name=badge.name,
        description=badge.description,
        image_url=badge_image_url(badge.image_path),
        icon_url=badge_image_url(badge.icon_path),
        color=badge.color,
    )


def owned_badge(owned: UserBadge) -> OwnedBadge:
    return OwnedBadge(
        **badge_view(owned.badge).model_dump(), claimed_at=owned.created_at
    )
