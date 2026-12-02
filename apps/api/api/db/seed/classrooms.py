import logging
from pathlib import Path

from sigaa_client import lookup_key
from sqlalchemy import delete, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Classroom, Subject
from api.db.professors import (
    SeenProfessor,
    save_classroom_professors,
    save_professors,
)
from api.db.seed import DATA_DIR, read_csv, required, upsert
from api.logger import event

CLASSROOMS_CSV = DATA_DIR / "classrooms.csv"
KEY = ("subject_code", "number", "semester")
_KEY_COLUMNS = (Classroom.subject_code, Classroom.number, Classroom.semester)
# Horário e sala das gravadas são do sync, que replaneja as aulas.
FIELDS = ("vacancies", "occupied")

type ClassroomKey = tuple[str, str, str]


def _key(classroom: Classroom) -> ClassroomKey:
    return classroom.subject_code, classroom.number, classroom.semester


async def _drop_missing(session: AsyncSession, kept: list[Classroom]) -> None:
    """Apaga as turmas dos semestres do CSV que ele não traz; os vínculos saem em cascata."""
    semesters = {c.semester for c in kept}
    if not semesters:
        return
    keys = {_key(c) for c in kept}
    rows = await session.execute(
        select(Classroom.id, *_KEY_COLUMNS).where(Classroom.semester.in_(semesters))
    )
    stale = [row.id for row in rows if tuple(row[1:]) not in keys]
    if stale:
        await session.execute(delete(Classroom).where(Classroom.id.in_(stale)))


def read_classrooms(
    path: Path = CLASSROOMS_CSV,
) -> list[tuple[Classroom, list[str]]]:
    """As turmas do CSV (`subject_code,number,semester,schedule,room,vacancies,occupied,professors`) e os nomes dos docentes."""
    names: dict[ClassroomKey, list[str]] = {}

    def parse(row: dict[str, str]) -> Classroom:
        classroom = Classroom(
            subject_code=required(row, "subject_code", path).upper(),
            number=required(row, "number", path),
            semester=required(row, "semester", path),
            schedule=row["schedule"].strip() or None,
            room=row["room"].strip() or None,
            vacancies=int(row["vacancies"]) if row["vacancies"] else None,
            occupied=int(row["occupied"]) if row["occupied"] else None,
        )
        names[_key(classroom)] = [
            name.strip() for name in row["professors"].split(";") if name.strip()
        ]
        return classroom

    classrooms = read_csv(path, parse, unique=(KEY,))
    return [(classroom, names[_key(classroom)]) for classroom in classrooms]


async def seed_classrooms(
    session: AsyncSession,
    path: Path = CLASSROOMS_CSV,
    *,
    replace_semester: bool = False,
) -> None:
    subjects = set(await session.scalars(select(Subject.code)))
    read = read_classrooms(path)
    offer = [(c, names) for c, names in read if c.subject_code in subjects]
    if skipped := len(read) - len(offer):
        unknown = sorted({c.subject_code for c, _ in read} - subjects)
        event(
            "seed.classrooms_skipped",
            level=logging.WARNING,
            skipped_count=skipped,
            skipped_subjects=", ".join(unknown),
        )
    await upsert(session, Classroom, [c for c, _ in offer], KEY, FIELDS)
    if replace_semester:
        await _drop_missing(session, [c for c, _ in offer])

    # Turma sem docente no CSV fica com os da lista de participantes.
    named = {_key(c): names for c, names in offer if names}
    if not named:
        return
    columns = (Classroom.subject_code, Classroom.number, Classroom.semester)
    rows = await session.execute(
        select(Classroom.id, *columns).where(tuple_(*columns).in_(named))
    )
    ids = {(code, number, semester): id_ for id_, code, number, semester in rows}
    unique = {lookup_key(name): name for names in named.values() for name in names}
    seen = [SeenProfessor(name=name) for name in unique.values()]
    professors = dict(zip(unique, await save_professors(session, seen), strict=True))
    await save_classroom_professors(
        session,
        {
            ids[key]: [professors[lookup_key(name)] for name in names]
            for key, names in named.items()
        },
    )
