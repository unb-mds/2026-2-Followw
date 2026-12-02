import pytest
from sqlalchemy import select

from api.db.models import Classroom, Subject
from api.db.seed.classrooms import seed_classrooms


def _csv(tmp_path, *lines):
    path = tmp_path / "classrooms.csv"
    path.write_text(
        "subject_code,number,semester,schedule,room,vacancies,occupied,professors\n"
        + "\n".join(lines)
        + "\n",
        encoding="utf-8",
    )
    return path


async def _numbers(async_database):
    async with async_database() as session:
        rows = await session.execute(
            select(Classroom.semester, Classroom.number).order_by(
                Classroom.semester, Classroom.number
            )
        )
        return [tuple(row) for row in rows]


@pytest.fixture
async def antigas(async_database, tmp_path):
    async with async_database.begin() as session:
        session.add(Subject(code="FGA0001", name="A", unit_id=673))
    async with async_database.begin() as session:
        await seed_classrooms(
            session,
            _csv(
                tmp_path,
                "FGA0001,01,2026.1,,,,,",
                "FGA0001,01,2026.2,,,,,",
                "FGA0001,02,2026.2,,,,,",
            ),
        )


async def test_sem_a_flag_turmas_ausentes_do_csv_ficam(
    async_database, tmp_path, antigas
):
    async with async_database.begin() as session:
        await seed_classrooms(session, _csv(tmp_path, "FGA0001,01,2026.2,,,,,"))

    assert len(await _numbers(async_database)) == 3


async def test_replace_semester_remove_so_as_ausentes_dos_semestres_do_csv(
    async_database, tmp_path, antigas
):
    async with async_database.begin() as session:
        await seed_classrooms(
            session,
            _csv(tmp_path, "FGA0001,01,2026.2,,,,,"),
            replace_semester=True,
        )

    assert await _numbers(async_database) == [("2026.1", "01"), ("2026.2", "01")]


async def test_replace_semester_com_csv_sem_turmas_validas_nao_apaga_nada(
    async_database, tmp_path, antigas
):
    async with async_database.begin() as session:
        await seed_classrooms(
            session,
            _csv(tmp_path, "XYZ9999,01,2026.2,,,,,"),
            replace_semester=True,
        )

    assert len(await _numbers(async_database)) == 3
