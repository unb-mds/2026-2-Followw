from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from api.db.models import Professor, Unit
from api.db.pagination import paginate
from api.db.search import contains_all_terms


class ProfessorRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def units(self, q: str | None) -> list[Unit]:
        unit_ids = select(Professor.unit_id).where(Professor.siape.is_not(None))
        statement = select(Unit).where(Unit.id.in_(unit_ids))
        if q and q.strip():
            statement = statement.where(
                contains_all_terms(func.concat_ws(" ", Unit.code, Unit.name), q)
            )
        return list(await self._session.scalars(statement.order_by(Unit.name, Unit.id)))

    async def list(
        self,
        q: str | None,
        unit_id: int | None,
        semester: str | None,
        page: int,
        page_size: int,
    ) -> tuple[list[Professor], int]:
        # Os vistos só nas turmas, sem siape, não têm perfil público.
        conditions = [Professor.siape.is_not(None)]
        statement = select(Professor)
        if q is not None:
            statement = statement.outerjoin(Unit, Professor.unit_id == Unit.id)
            conditions.append(
                contains_all_terms(
                    func.concat_ws(" ", Professor.name, Unit.code, Unit.name), q
                )
            )
        if unit_id is not None:
            conditions.append(Professor.unit_id == unit_id)
        if semester is not None:
            conditions.append(Professor.disciplines.contains([{"semester": semester}]))
        return await paginate(
            self._session,
            statement.options(
                load_only(
                    Professor.siape,
                    Professor.name,
                    Professor.unit_id,
                    Professor.photo,
                )
            )
            .where(*conditions)
            .order_by(Professor.name, Professor.siape),
            page,
            page_size,
        )

    async def get(self, siape: str) -> Professor | None:
        return await self._session.scalar(
            select(Professor).where(Professor.siape == siape)
        )
