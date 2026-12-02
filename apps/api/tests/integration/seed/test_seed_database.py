from sqlalchemy import func, select

from api.db.models import Classroom, Professor, Subject
from api.db.seed import run


async def test_seed_pula_csvs_locais_ausentes(async_database, tmp_path, monkeypatch):
    events = []
    monkeypatch.setattr(run, "CLASSROOMS_CSV", tmp_path / "classrooms.csv")
    monkeypatch.setattr(run, "PROFESSORS_CSV", tmp_path / "professors.csv")
    monkeypatch.setattr(run, "event", lambda name, **fields: events.append(name))

    async with async_database.begin() as session:
        await run.seed_database(session)

    assert events == ["seed.classrooms_missing", "seed.professors_missing"]
    async with async_database() as session:
        assert await session.scalar(select(func.count()).select_from(Subject))
        assert not await session.scalar(select(func.count()).select_from(Classroom))
        assert not await session.scalar(select(func.count()).select_from(Professor))
