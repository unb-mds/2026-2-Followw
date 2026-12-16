import csv
import re
from collections import deque
from pathlib import Path

from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models import Curriculum, CurriculumEquivalence, Requirements, Subject
from api.db.seed import DATA_DIR, read_csv, required, upsert

SUBJECTS_CSV = DATA_DIR / "subjects.csv"
CURRICULUM_EQUIVALENCES_CSV = DATA_DIR / "curriculum_equivalences.csv"
REQUIREMENTS = ("prerequisites", "corequisites", "equivalences")

_TOKEN = re.compile(r"[()]|[^\s()]+")
_OPERATORS = ("(", ")", "E", "OU")

type _Terms = list[tuple[str, ...]]


def read_subjects(path: Path = SUBJECTS_CSV) -> list[Subject]:
    """Os componentes do CSV (`code,name,hours,unit_id,prerequisites,...`)."""
    return read_csv(
        path,
        lambda row: Subject(
            code=required(row, "code", path).upper(),
            name=required(row, "name", path),
            hours=int(row["hours"]) if row["hours"] else None,
            unit_id=int(row["unit_id"]) if row["unit_id"] else None,
            **{field: parse_requirements(row[field]) for field in REQUIREMENTS},
        ),
        unique=(("code",),),
    )


async def seed_subjects(session: AsyncSession, path: Path = SUBJECTS_CSV) -> None:
    """As unidades precisam estar gravadas."""
    await upsert(
        session,
        Subject,
        read_subjects(path),
        ("code",),
        ("name", "hours", "unit_id", *REQUIREMENTS),
        preserve_when_none=("hours", "unit_id"),
    )


def read_curriculum_equivalences(
    path: Path = CURRICULUM_EQUIVALENCES_CSV,
) -> list[dict[str, object]]:
    """Equivalências específicas ativas, agrupadas por `(curriculum_sigaa_id, subject_code)`."""
    merged: dict[tuple[int, str], list[tuple[str, ...]]] = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            if (row.get("end_semester") or "").strip():
                continue
            equivalences = parse_requirements(required(row, "equivalences", path))
            if equivalences is None:
                continue
            key = (
                int(required(row, "curriculum_sigaa_id", path)),
                required(row, "subject_code", path).upper(),
            )
            terms = merged.setdefault(key, [])
            for term in equivalences:
                pair = tuple(term)
                if pair not in terms:
                    terms.append(pair)
    return [
        {
            "curriculum_sigaa_id": curriculum_sigaa_id,
            "subject_code": subject_code,
            "equivalences": [list(term) for term in terms],
        }
        for (curriculum_sigaa_id, subject_code), terms in merged.items()
    ]


async def seed_curriculum_equivalences(
    session: AsyncSession, path: Path = CURRICULUM_EQUIVALENCES_CSV
) -> None:
    """Currículos e componentes precisam estar gravados."""
    raw = read_curriculum_equivalences(path)
    curricula = dict(
        (await session.execute(select(Curriculum.sigaa_id, Curriculum.id))).all()
    )
    subjects = set(await session.scalars(select(Subject.code)))
    payload = [
        {
            "curriculum_id": curricula[int(str(item["curriculum_sigaa_id"]))],
            "subject_code": item["subject_code"],
            "equivalences": item["equivalences"],
        }
        for item in raw
        if int(str(item["curriculum_sigaa_id"])) in curricula
        and item["subject_code"] in subjects
    ]
    await session.execute(delete(CurriculumEquivalence))
    for start in range(0, len(payload), 1000):
        await session.execute(
            insert(CurriculumEquivalence), payload[start : start + 1000]
        )


def parse_requirements(expression: str) -> Requirements | None:
    """`( ( A E B ) OU ( C ) )` -> `[["A", "B"], ["C"]]`; E de OUs vira OU de Es."""
    tokens = deque(_TOKEN.findall(expression))
    if not tokens:
        return None
    try:
        terms = _or(tokens)
        if tokens:
            raise ValueError
    except ValueError, IndexError:
        raise ValueError(f"Requisito malformado: `{expression}`.") from None
    return [list(t) for t in dict.fromkeys(terms)]


def _or(tokens: deque[str]) -> _Terms:
    terms = _and(tokens)
    while tokens and tokens[0] == "OU":
        tokens.popleft()
        terms += _and(tokens)
    return terms


def _and(tokens: deque[str]) -> _Terms:
    terms = _atom(tokens)
    while tokens and tokens[0] == "E":
        tokens.popleft()
        right = _atom(tokens)
        terms = [tuple(dict.fromkeys(a + b)) for a in terms for b in right]
    return terms


def _atom(tokens: deque[str]) -> _Terms:
    token = tokens.popleft()
    if token == "(":
        terms = _or(tokens)
        if tokens.popleft() != ")":
            raise ValueError
        return terms
    if token in _OPERATORS:
        raise ValueError
    return [(token.upper(),)]
