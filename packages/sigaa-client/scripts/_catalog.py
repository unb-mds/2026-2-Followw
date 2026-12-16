"""Liga os CSVs de dados aos componentes, sem rede: quem falta, de onde vem e a linha final."""

import csv
import json
import re
from collections.abc import Iterable, Mapping
from pathlib import Path

from sigaa_client import SubjectDetails, lookup_key

REQUIREMENTS = ("prerequisites", "corequisites", "equivalences")
COLUMNS = ("code", "name", "hours", "unit_id", *REQUIREMENTS)
EQUIVALENCE_COLUMNS = (
    "curriculum_sigaa_id",
    "subject_code",
    "equivalences",
    "start_semester",
    "end_semester",
)
_CODE_RE = re.compile(r"\b[A-Z]+[0-9]+\b")

type Row = Mapping[str, object]
type Source = tuple[int, int]
type CurriculumKey = tuple[str, str | None]


def referenced_codes(rows: Iterable[Row]) -> set[str]:
    """Os códigos citados nos requisitos das linhas de componentes."""
    return {
        code
        for row in rows
        for field in REQUIREMENTS
        for code in _CODE_RE.findall(str(row.get(field) or ""))
    }


def read_reference_codes(paths: Iterable[Path]) -> set[str]:
    """Os códigos que turmas, matrizes e docentes citam nos CSVs."""
    codes: set[str] = set()
    for path in paths:
        with path.open(encoding="utf-8", newline="") as file:
            for row in csv.DictReader(file):
                for field in ("subject_code", "subject_codes"):
                    codes.update(_CODE_RE.findall((row.get(field) or "").upper()))
                for disciplines in json.loads(row.get("disciplines") or "{}").values():
                    codes.update(code.strip().upper() for code in disciplines)
    return codes


def read_curriculum_sources(path: Path) -> dict[str, list[Source]]:
    """Por código, as matrizes `(curso, currículo)` que o trazem, na ordem do CSV."""
    sources: dict[str, list[Source]] = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            source = (int(row["course_sigaa_id"]), int(row["curriculum_sigaa_id"]))
            for code in row["subject_codes"].split():
                known = sources.setdefault(code.strip().upper(), [])
                if source not in known:
                    known.append(source)
    return sources


def read_unit_ids(path: Path) -> dict[str, int]:
    """O id de cada unidade pelo nome, ignorando acento e caixa."""
    with path.open(encoding="utf-8", newline="") as file:
        return {lookup_key(row["name"]): int(row["id"]) for row in csv.DictReader(file)}


def read_curriculum_ids(path: Path) -> dict[CurriculumKey, int]:
    """O `sigaa_id` de cada currículo por `(code, valid_from)` e, quando único, por `(code, None)`."""
    if not path.exists():
        return {}
    by_pair: dict[CurriculumKey, int] = {}
    by_code: dict[str, list[int]] = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            sigaa_id = int(row["sigaa_id"])
            code = row["code"].strip()
            valid_from = row["valid_from"].strip() or None
            by_pair[(code, valid_from)] = sigaa_id
            by_code.setdefault(code, []).append(sigaa_id)
    for code, ids in by_code.items():
        if len(ids) == 1:
            by_pair[(code, None)] = ids[0]
    return by_pair


def read_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as file:
        reader = csv.DictReader(file)
        if not set(COLUMNS) <= set(reader.fieldnames or ()):
            raise ValueError(f"{path.name} sem as colunas {', '.join(COLUMNS)}.")
        return list(reader)


def read_equivalence_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as file:
        reader = csv.DictReader(file)
        if not set(EQUIVALENCE_COLUMNS) <= set(reader.fieldnames or ()):
            raise ValueError(
                f"{path.name} sem as colunas {', '.join(EQUIVALENCE_COLUMNS)}."
            )
        return list(reader)


def subject_row(
    subject: SubjectDetails, unit_ids: Mapping[str, int]
) -> dict[str, object]:
    unit_id = unit_ids.get(lookup_key(subject.unit)) if subject.unit else None
    return subject.model_dump(include={"code", "name", "hours", *REQUIREMENTS}) | {
        "unit_id": unit_id
    }


def equivalence_rows(
    subject: SubjectDetails, curriculum_ids: Mapping[CurriculumKey, int]
) -> list[dict[str, object]]:
    if not subject.code or not subject.specific_equivalences:
        return []
    rows: list[dict[str, object]] = []
    seen: set[tuple[object, ...]] = set()
    for item in subject.specific_equivalences:
        curriculum_id = curriculum_ids.get(
            (item.curriculum_code, item.curriculum_valid_from)
        )
        if curriculum_id is None:
            curriculum_id = curriculum_ids.get((item.curriculum_code, None))
        if curriculum_id is None:
            continue
        key = (
            curriculum_id,
            subject.code,
            item.equivalences,
            item.start_semester,
            item.end_semester,
        )
        if key in seen:
            continue
        seen.add(key)
        rows.append(
            {
                "curriculum_sigaa_id": curriculum_id,
                "subject_code": subject.code,
                "equivalences": item.equivalences,
                "start_semester": item.start_semester,
                "end_semester": item.end_semester,
            }
        )
    return rows
