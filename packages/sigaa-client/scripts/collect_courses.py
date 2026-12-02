"""Coleta os cursos de graduação da lista pública, ligados às unidades de `units.csv`."""

import argparse
import asyncio
import csv
from collections import defaultdict
from pathlib import Path

from _collect import (
    DATA_DIR,
    TIMEOUT,
    ensure_free,
    valid_rows,
    with_retries,
    write_csv,
)

from sigaa_client import PublicCourse, SigaaPublicClient

OUTPUT = DATA_DIR / "courses.csv"
UNITS = DATA_DIR / "units.csv"
# O curso com este id (Artes Visuais) foi desativado.
IGNORED_COURSES = {414553}
COURSE_COLUMNS = ("id", "unit_id", "shift", "degree", "modality", "name")


async def collect_courses() -> list[PublicCourse]:
    async with SigaaPublicClient(timeout=TIMEOUT) as client:
        courses = await with_retries(client.courses.list_courses, "dos cursos")
    return [course for course in courses if course.sigaa_id not in IGNORED_COURSES]


def read_unit_codes(path: Path = UNITS) -> dict[str, int]:
    """O id de cada unidade pelo código; código repetido não identifica a unidade."""
    by_code: dict[str, list[int]] = defaultdict(list)
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            by_code[row["code"]].append(int(row["id"]))
    return {code: ids[0] for code, ids in by_code.items() if len(ids) == 1}


def rows(
    courses: list[PublicCourse], unit_codes: dict[str, int]
) -> list[dict[str, object]]:
    unknown = sorted({c.unit_code for c in courses} - unit_codes.keys())
    if unknown:
        raise RuntimeError(f"Unidades fora de units.csv (ou repetidas): {unknown}.")
    return [
        {
            "id": course.sigaa_id,
            "unit_id": unit_codes[course.unit_code],
            "shift": course.shift or "",
            "degree": course.degree or "",
            "modality": course.modality or "",
            "name": course.name,
        }
        for course in sorted(courses, key=lambda c: c.sigaa_id)
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--units", type=Path, default=UNITS)
    args = parser.parse_args()
    ensure_free(args.output)
    table = valid_rows(
        rows(asyncio.run(collect_courses()), read_unit_codes(args.units)),
        ("shift", "degree", "modality", "name"),
        "cursos",
    )
    write_csv((args.output, COURSE_COLUMNS, table))
    print(f"Salvo em {args.output}: {len(table)} cursos.")


if __name__ == "__main__":
    main()
