import importlib
from pathlib import Path

import pytest


@pytest.fixture
def valid_rows(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    return importlib.import_module("_collect").valid_rows


def test_linha_sem_campo_obrigatorio_e_ignorada(valid_rows, capsys):
    rows = [
        {"id": 1, "shift": "DIURNO", "name": "TURISMO"},
        {"id": 2, "shift": "", "name": "DIREITO"},
        {"id": 3, "shift": "NOTURNO", "name": "   "},
        {"id": 4, "shift": None, "name": "FÍSICA"},
    ]
    assert valid_rows(rows, ("shift", "name"), "cursos") == rows[:1]
    assert "Ignorados 3 cursos sem shift/name: 2, 3, 4." in capsys.readouterr().out


def test_linhas_completas_ficam_como_estao(valid_rows, capsys):
    rows = [{"id": 1, "name": "A"}, {"id": 2, "name": "B"}]
    assert valid_rows(rows, ("name",), "cursos") == rows
    assert capsys.readouterr().out == ""


def test_nenhuma_linha_valida_barra_a_gravacao(valid_rows):
    with pytest.raises(RuntimeError, match="nada foi salvo"):
        valid_rows([{"id": 1, "name": ""}], ("name",), "cursos")


def test_curso_incompleto_barra_a_coleta_e_aponta_o_campo(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    script = importlib.import_module("collect_courses")
    from sigaa_client import PublicCourse

    course = PublicCourse(
        sigaa_id=7, name="TURISMO", degree="Bacharelado", shift=None, unit_code="CET"
    )
    with pytest.raises(
        RuntimeError, match="curso 7 sem `shift`; curso 7 sem `modality`"
    ):
        script.rows([course], {"CET": 1})
