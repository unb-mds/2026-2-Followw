import pytest
from sqlalchemy import UniqueConstraint

from api.db.models import CurriculumEquivalence
from api.db.seed.subjects import read_curriculum_equivalences


def test_tabela_curriculum_equivalences_tem_colunas_obrigatorias_e_unique():
    table = CurriculumEquivalence.__table__
    expected = {
        "id",
        "curriculum_id",
        "subject_code",
        "equivalences",
        "created_at",
        "updated_at",
    }
    assert set(table.columns.keys()) == expected
    assert all(not col.nullable for col in table.columns)
    uniques = [
        tuple(c.name for c in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    ]
    assert ("curriculum_id", "subject_code") in uniques


def test_le_equivalencias_especificas_ativas_e_agrupa_por_curriculo_e_materia(tmp_path):
    path = tmp_path / "curriculum_equivalences.csv"
    path.write_text(
        "curriculum_sigaa_id,subject_code,equivalences,start_semester,end_semester\n"
        "101,fga0158,CIC0151,2016.1,\n"
        "101,FGA0158,( ( CIC0151 ) OU ( CIC0197 ) ),2018.1,\n"
        "202,FGA0158,( ( CIC0151 E CIC0197 ) OU ( MAT0025 ) ),,\n"
        "303,FGA0158,CIC0151,2010.1,2024.2\n",
        encoding="utf-8",
    )
    assert read_curriculum_equivalences(path) == [
        {
            "curriculum_sigaa_id": 101,
            "subject_code": "FGA0158",
            "equivalences": [["CIC0151"], ["CIC0197"]],
        },
        {
            "curriculum_sigaa_id": 202,
            "subject_code": "FGA0158",
            "equivalences": [["CIC0151", "CIC0197"], ["MAT0025"]],
        },
    ]


def test_expressao_malformada_em_equivalencias_especificas_falha(tmp_path):
    path = tmp_path / "curriculum_equivalences.csv"
    path.write_text(
        "curriculum_sigaa_id,subject_code,equivalences,start_semester,end_semester\n"
        "101,FGA0158,( ( CIC0151,2016.1,\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Requisito malformado"):
        read_curriculum_equivalences(path)


def test_campo_obrigatorio_vazio_em_equivalencias_especificas_falha(tmp_path):
    path = tmp_path / "curriculum_equivalences.csv"
    path.write_text(
        "curriculum_sigaa_id,subject_code,equivalences,start_semester,end_semester\n"
        "101,FGA0158,,2016.1,\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="sem `equivalences`"):
        read_curriculum_equivalences(path)
