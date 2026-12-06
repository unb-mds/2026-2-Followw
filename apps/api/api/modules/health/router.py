from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import text

from api.cache import no_store
from api.db.main import SessionmakerDep

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok"]


# Só o banco derruba o healthcheck: o Redis é opcional.
@router.get("", response_model=Health, include_in_schema=False)
async def health(sessionmaker: SessionmakerDep, response: Response) -> Health:
    no_store(response)
    try:
        async with sessionmaker() as session:
            await session.execute(text("SELECT 1"))
    except Exception as error:
        raise HTTPException(503, "Database unavailable") from error
    return Health(status="ok")
