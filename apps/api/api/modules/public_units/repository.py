from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Unit
from api.db.search import contains_all_terms


class PublicUnitRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list(self, q: str | None) -> list[Unit]:
        statement = select(Unit)
        if q and q.strip():
            statement = statement.where(
                contains_all_terms(func.concat_ws(" ", Unit.code, Unit.name), q)
            )
        return list(await self._session.scalars(statement.order_by(Unit.name, Unit.id)))
