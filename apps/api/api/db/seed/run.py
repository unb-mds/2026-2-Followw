import logging
from collections.abc import Awaitable, Callable
from pathlib import Path
from time import perf_counter

from sqlalchemy.ext.asyncio import AsyncSession

from api.db.seed.classrooms import CLASSROOMS_CSV, seed_classrooms
from api.db.seed.courses import seed_courses
from api.db.seed.curricula import seed_curricula
from api.db.seed.professors import PROFESSORS_CSV, seed_professors
from api.db.seed.subjects import (
    CURRICULUM_EQUIVALENCES_CSV,
    seed_curriculum_equivalences,
    seed_subjects,
)
from api.db.seed.units import seed_units
from api.logger import event


async def _step(position: str, name: str, seed: Callable[[], Awaitable[None]]) -> None:
    started = perf_counter()
    await seed()
    print(f"[{position}] {name}: ok ({perf_counter() - started:.1f}s)", flush=True)


async def _seed_if_present(
    seed: Callable[..., Awaitable[None]],
    session: AsyncSession,
    path: Path,
    **options: bool,
) -> None:
    """CSVs gerados localmente ficam fora do Git: sem o arquivo, o seed é pulado."""
    if not path.is_file():
        event(f"seed.{path.stem}_missing", level=logging.WARNING)
        print(f"{path.name} não encontrado: seed pulado.", flush=True)
        return
    await seed(session, path, **options)


async def seed_database(
    session: AsyncSession, *, replace_semester: bool = False
) -> None:
    """Grava os dados de referência; a ordem importa."""
    steps = [
        ("Unidades", lambda: seed_units(session)),
        ("Cursos", lambda: seed_courses(session)),
        ("Currículos", lambda: seed_curricula(session)),
        ("Componentes", lambda: seed_subjects(session)),
        (
            "Equivalências específicas",
            lambda: _seed_if_present(
                seed_curriculum_equivalences,
                session,
                CURRICULUM_EQUIVALENCES_CSV,
            ),
        ),
        (
            "Turmas",
            lambda: _seed_if_present(
                seed_classrooms,
                session,
                CLASSROOMS_CSV,
                replace_semester=replace_semester,
            ),
        ),
        (
            "Docentes",
            lambda: _seed_if_present(seed_professors, session, PROFESSORS_CSV),
        ),
    ]
    for number, (name, seed) in enumerate(steps, 1):
        await _step(f"{number}/{len(steps)}", name, seed)
