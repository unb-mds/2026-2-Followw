import pytest

from api.db.seed.classrooms import read_classrooms
from api.db.seed.professors import read_professors
from api.db.seed.subjects import read_subjects
from api.db.seed.units import read_units

UNITS = ("id,code,name", "1,FCTE,{}")
SUBJECTS = (
    "code,name,hours,unit_id,prerequisites,corequisites,equivalences",
    "{},{},,,,,",
)
CLASSROOMS = (
    "subject_code,number,semester,schedule,room,vacancies,occupied,professors",
    "{},{},{},,,,,",
)
PROFESSORS = (
    "siape,name,unit_id,photo,description,education,interests,lattes,email,disciplines",
    "1,{},1,,,,,,,{{}}",
)


def _write(tmp_path, header, line):
    path = tmp_path / "dados.csv"
    path.write_text(f"{header}\n{line}\n", encoding="utf-8")
    return path


@pytest.mark.parametrize(
    ("read", "table", "values", "field"),
    [
        (read_units, UNITS, ["  "], "name"),
        (read_subjects, SUBJECTS, ["", "NOME"], "code"),
        (read_subjects, SUBJECTS, ["A1", " "], "name"),
        (read_classrooms, CLASSROOMS, ["", "1", "2026.2"], "subject_code"),
        (read_classrooms, CLASSROOMS, ["A1", "", "2026.2"], "number"),
        (read_classrooms, CLASSROOMS, ["A1", "1", ""], "semester"),
        (read_professors, PROFESSORS, [""], "name"),
    ],
)
def test_coluna_obrigatoria_vazia_e_barulhenta(tmp_path, read, table, values, field):
    header, template = table
    path = _write(tmp_path, header, template.format(*values))

    with pytest.raises(ValueError, match=f"sem `{field}` em dados.csv"):
        read(path)


def test_linha_com_coluna_vazia_aponta_a_primeira_coluna(tmp_path):
    path = _write(tmp_path, UNITS[0], "7,FCTE,")

    with pytest.raises(ValueError, match=r"Linha id=7 sem `name`"):
        read_units(path)
