"""Coleta os perfis e as disciplinas de graduação dos docentes públicos."""

import argparse
import asyncio
import json
from pathlib import Path

from _collect import (
    DATA_DIR,
    WORKERS,
    collect_by_unit,
    ensure_free,
    load_units,
    valid_rows,
    write_csv,
)

from sigaa_client import ProfessorProfile, SigaaPublicClient, Unit

OUTPUT = DATA_DIR / "professors.csv"
PROFESSOR_COLUMNS = (
    "siape",
    "name",
    "unit_id",
    "photo",
    "description",
    "education",
    "interests",
    "lattes",
    "email",
    "disciplines",
)


async def collect_professors(
    only: list[str] | None = None, workers: int = WORKERS
) -> list[ProfessorProfile]:
    units = await load_units(only, lambda client: client.professors.list_units())
    progress: dict[int, dict[str, ProfessorProfile]] = {}

    async def collect_unit(
        client: SigaaPublicClient, unit: Unit
    ) -> dict[str, ProfessorProfile]:
        found = progress.setdefault(unit.id, {})
        for professor in await client.professors.search(unit):
            if professor.siape not in found:
                found[professor.siape] = await client.professors.get_profile(professor)
        return found

    by_unit = await collect_by_unit(
        units, collect_unit, lambda found: f"{len(found)} docentes", workers
    )
    professors: dict[str, ProfessorProfile] = {}
    for unit_id, found in sorted(by_unit.items()):
        for siape, professor in found.items():
            previous = professors.get(siape)
            if previous is not None and previous.name != professor.name:
                raise RuntimeError(
                    f"SIAPE {siape} com nomes diferentes entre unidades."
                )
            professors.setdefault(siape, professor)
    if not professors:
        raise RuntimeError("Nenhum docente encontrado; nada foi salvo.")
    return [professors[siape] for siape in sorted(professors, key=int)]


def rows(
    professors: list[ProfessorProfile],
) -> list[dict[str, object]]:
    profiles = []
    for professor in professors:
        by_semester: dict[str, dict[str, int]] = {}
        for discipline in professor.disciplines:
            codes = by_semester.setdefault(discipline.semester, {})
            codes[discipline.code] = discipline.occurrences
        profiles.append(
            {
                **professor.model_dump(exclude={"unit", "disciplines", "url"}),
                "unit_id": professor.unit.id,
                "education": (
                    json.dumps(
                        [degree.model_dump() for degree in professor.education],
                        ensure_ascii=False,
                        separators=(",", ":"),
                    )
                    if professor.education
                    else ""
                ),
                "disciplines": json.dumps(
                    by_semester, ensure_ascii=False, separators=(",", ":")
                ),
            }
        )
    return profiles


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--unit", action="append", help="ID ou nome exato; repetível")
    parser.add_argument("--workers", type=int, default=WORKERS)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers precisa ser positivo")
    if args.unit and args.output.resolve() == OUTPUT.resolve():
        parser.error("--unit requer --output para não substituir o catálogo completo")
    ensure_free(args.output)
    profiles = valid_rows(
        rows(asyncio.run(collect_professors(args.unit, args.workers))),
        ("name",),
        "docentes",
    )
    write_csv((args.output, PROFESSOR_COLUMNS, profiles))
    print(f"Salvo em {args.output}: {len(profiles)} docentes.")


if __name__ == "__main__":
    main()
