from typing import Annotated

from fastapi import Depends

from api.db.main import DatabaseDep
from api.modules.public_units.repository import PublicUnitRepository
from api.schemas import UnitRef


class PublicUnitService:
    def __init__(self, db: DatabaseDep) -> None:
        self._db = db

    async def list(self, q: str | None) -> list[UnitRef]:
        units = await self._db.read(
            lambda session: PublicUnitRepository(session).list(q)
        )
        return [UnitRef.model_validate(unit) for unit in units]


PublicUnitServiceDep = Annotated[PublicUnitService, Depends()]
