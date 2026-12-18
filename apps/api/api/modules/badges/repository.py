from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Badge, UserBadge


class BadgeRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def catalog(self, keys: Sequence[str]) -> list[Badge]:
        """Os emblemas cadastrados entre `keys`, na ordem de `keys`."""
        rows = await self._session.scalars(select(Badge).where(Badge.key.in_(keys)))
        found = {badge.key: badge for badge in rows}
        return [found[key] for key in keys if key in found]

    async def owned(self, user_id: UUID) -> list[UserBadge]:
        """Os emblemas do usuário, do resgate mais recente ao mais antigo."""
        rows = await self._session.scalars(
            select(UserBadge)
            .where(UserBadge.user_id == user_id)
            .order_by(UserBadge.created_at.desc(), UserBadge.badge_key)
        )
        return list(rows)

    async def has_source(self, user_id: UUID, source: str) -> bool:
        return bool(
            await self._session.scalar(
                select(
                    exists().where(
                        UserBadge.user_id == user_id, UserBadge.source == source
                    )
                )
            )
        )

    async def claim(self, user_id: UUID, key: str, source: str) -> UserBadge:
        self._session.add(UserBadge(user_id=user_id, badge_key=key, source=source))
        await self._session.flush()
        # Volta a ler para trazer o `created_at` do banco e o emblema.
        claimed = await self._session.scalar(
            select(UserBadge)
            .where(UserBadge.user_id == user_id, UserBadge.badge_key == key)
            .execution_options(populate_existing=True)
        )
        assert claimed is not None
        return claimed
