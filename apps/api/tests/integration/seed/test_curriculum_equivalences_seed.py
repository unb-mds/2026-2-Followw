import pytest
from sqlalchemy import select

from api.db.models import Course, Curriculum, CurriculumEquivalence, Subject
from api.db.seed.subjects import seed_curriculum_equivalences


def _csv(tmp_path, name, *lines):
    path = tmp_path / name
    path.write_text(
        "curriculum_sigaa_id,subject_code,equivalences,start_semester,end_semester\n"
        + "\n".join(lines)
        + ("\n" if lines else ""),
        encoding="utf-8",
    )
    return path


async def _prepare(async_database):
    async with async_database.begin() as session:
        course = Course(
            sigaa_id=10, name="SOFTWARE", shift="D", unit_id=673, modality="Presencial"
        )
        session.add(course)
        await session.flush()
        curriculum = Curriculum(
            course_id=course.id,
            sigaa_id=101,
            code="100/1",
            valid_from="2020.1",
            created_year=2020,
            active=True,
            shift="D",
            matrix="SOFTWARE",
        )
        session.add(curriculum)
        await session.flush()
        session.add_all(
            [Subject(code="FGA0108", name="MD2"), Subject(code="FGA0158", name="OO")]
        )
        return curriculum.id


async def test_seed_grava_substitui_e_preserva_vigentes(async_database, tmp_path):
    curriculum_id = await _prepare(async_database)
    first = _csv(
        tmp_path,
        "first.csv",
        "101,FGA0108,MAT0038,2020.1,2026.2",
        "101,FGA0158,CIC0151,2020.1,2026.1",
        "101,FGA0158,CIC0197,2020.1,",
    )
    async with async_database.begin() as session:
        await seed_curriculum_equivalences(session, first)

    async with async_database() as session:
        rows = (await session.scalars(select(CurriculumEquivalence))).all()
    assert {row.subject_code: row.equivalences for row in rows} == {
        "FGA0108": [["MAT0038"]],
        "FGA0158": [["CIC0197"]],
    }

    second = _csv(tmp_path, "second.csv", "101,FGA0108,MAT0035,2020.1,2027.1")
    async with async_database.begin() as session:
        await seed_curriculum_equivalences(session, second)

    async with async_database() as session:
        (row,) = (await session.scalars(select(CurriculumEquivalence))).all()
    assert (row.curriculum_id, row.subject_code, row.equivalences) == (
        curriculum_id,
        "FGA0108",
        [["MAT0035"]],
    )


async def test_seed_vazio_ou_sem_correspondencia_preserva_catalogo_anterior(
    async_database, tmp_path
):
    await _prepare(async_database)
    valid = _csv(tmp_path, "valid.csv", "101,FGA0108,MAT0038,2020.1,")
    async with async_database.begin() as session:
        await seed_curriculum_equivalences(session, valid)

    for bad, pattern in [
        (_csv(tmp_path, "empty.csv"), "vazio"),
        (_csv(tmp_path, "unmatched.csv", "999,FGA0108,MAT0038,2020.1,"), "corresponde"),
    ]:
        with pytest.raises(ValueError, match=pattern):
            async with async_database.begin() as session:
                await seed_curriculum_equivalences(session, bad)

    async with async_database() as session:
        (row,) = (await session.scalars(select(CurriculumEquivalence))).all()
    assert (row.subject_code, row.equivalences) == ("FGA0108", [["MAT0038"]])
