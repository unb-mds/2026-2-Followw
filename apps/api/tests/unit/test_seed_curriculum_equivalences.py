import pytest

from api.db.seed.subjects import read_curriculum_equivalences


def test_le_equivalencias_especificas_reaproveitando_parse_de_requisitos(tmp_path):
    path = tmp_path / "curriculum_equivalences.csv"
    path.write_text(
        "curriculum_sigaa_id,subject_code,equivalences,start_semester,end_semester\n"
        "101,fga0158,CIC0151,2016.1,\n"
        "202,FGA0158,( ( CIC0151 E CIC0197 ) OU ( MAT0025 ) ),,2024.2\n",
        encoding="utf-8",
    )
    assert read_curriculum_equivalences(path) == [
        {
            "curriculum_sigaa_id": 101,
            "subject_code": "FGA0158",
            "equivalences": [["CIC0151"]],
            "start_semester": "2016.1",
            "end_semester": None,
        },
        {
            "curriculum_sigaa_id": 202,
            "subject_code": "FGA0158",
            "equivalences": [["CIC0151", "CIC0197"], ["MAT0025"]],
            "start_semester": None,
            "end_semester": "2024.2",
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
