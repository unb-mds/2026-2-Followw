import json
from collections import Counter, defaultdict
from pathlib import Path

from pydantic import TypeAdapter, ValidationError
from sigaa_client import ProfessorDegree, lookup_key
from sigaa_client.models import Siape
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from api.db.models import Professor
from api.db.seed import DATA_DIR, read_csv, required, upsert

PROFESSORS_CSV = DATA_DIR / "professors.csv"
_DEGREES = TypeAdapter(list[ProfessorDegree])
_SIAPE = TypeAdapter(Siape)


def _siape(row: dict[str, str], path: Path) -> str:
    value = required(row, "siape", path)
    try:
        return _SIAPE.validate_python(value)
    except ValidationError:
        raise ValueError(f"SIAPE inválido `{value}` em {path.name}.") from None


def _education(value: str) -> list[dict[str, object]] | None:
    if not value.strip():
        return None
    try:
        degrees = json.loads(value)
        if not isinstance(degrees, list) or not degrees:
            raise ValueError
        validated = _DEGREES.validate_python(degrees)
        for degree in validated:
            if not degree.level.strip():
                raise ValueError
    except (ValueError, ValidationError, TypeError) as exc:
        raise ValueError("Formação inválida no CSV de docentes.") from exc
    return [degree.model_dump() for degree in validated]


def _unique_pairs(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Disciplina ou semestre repetido: {key}.")
        result[key] = value
    return result


def _disciplines(value: str) -> list[dict[str, object]]:
    grouped = json.loads(value, object_pairs_hook=_unique_pairs)
    if not isinstance(grouped, dict):
        raise TypeError("Disciplinas inválidas no CSV de docentes.")
    disciplines = []
    seen = set()
    for semester, codes in grouped.items():
        if not semester.strip() or not isinstance(codes, dict):
            raise ValueError("Disciplinas inválidas no CSV de docentes.")
        for raw_code, occurrences in codes.items():
            code = raw_code.strip().upper()
            key = (semester.strip(), code)
            if (
                not code
                or type(occurrences) is not int
                or occurrences < 1
                or key in seen
            ):
                raise ValueError(f"Disciplina inválida ou repetida: {key}.")
            seen.add(key)
            disciplines.append(
                {"semester": key[0], "code": code, "occurrences": occurrences}
            )
    return disciplines


def read_professors(profiles_path: Path) -> list[Professor]:
    profiles = read_csv(
        profiles_path,
        lambda row: Professor(
            siape=_siape(row, profiles_path),
            name=required(row, "name", profiles_path),
            unit_id=int(row["unit_id"]),
            photo=row["photo"].strip() or None,
            description=row["description"].strip() or None,
            education=_education(row["education"]),
            interests=row["interests"].strip() or None,
            lattes=row["lattes"].strip() or None,
            email=row["email"].strip() or None,
            disciplines=_disciplines(row["disciplines"]),
        ),
        unique=(("siape",),),
    )
    if not profiles:
        raise ValueError("CSV de docentes vazio; catálogo anterior preservado.")
    return profiles


async def seed_professors(
    session: AsyncSession, profiles_path: Path = PROFESSORS_CSV
) -> None:
    professors = read_professors(profiles_path)
    await _adopt_unlisted(session, professors)
    await upsert(
        session,
        Professor,
        professors,
        ("siape",),
        (
            "name",
            "unit_id",
            "photo",
            "description",
            "education",
            "interests",
            "lattes",
            "email",
            "disciplines",
        ),
    )


async def _adopt_unlisted(session: AsyncSession, professors: list[Professor]) -> None:
    """Adota por nome apenas quando ele identifica um único docente no CSV e no banco."""
    catalog_names = Counter(lookup_key(item.name) for item in professors)
    saved_siapes = set()
    by_name: defaultdict[str, list[Professor]] = defaultdict(list)
    existing = await session.scalars(
        select(Professor).options(load_only(Professor.name, Professor.siape))
    )
    for row in existing:
        by_name[lookup_key(row.name)].append(row)
        saved_siapes.add(row.siape)
    for item in professors:
        name = lookup_key(item.name)
        if item.siape in saved_siapes or catalog_names[name] != 1:
            continue
        matches = by_name[name]
        if len(matches) == 1 and matches[0].siape is None:
            matches[0].siape = item.siape
    await session.flush()
