import importlib
from pathlib import Path

import pytest


@pytest.fixture
def collect(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    return importlib.import_module("_collect")


@pytest.fixture
def write_csv(collect):
    return collect.write_csv


@pytest.mark.parametrize("com_anterior", [True, False])
def test_falha_na_segunda_troca_restaura_o_lote(
    write_csv, tmp_path, monkeypatch, com_anterior
):
    matriz = tmp_path / "curricula.csv"
    componentes = tmp_path / "curriculum_components.csv"
    if com_anterior:
        matriz.write_bytes(b"matriz anterior\r\n")
    componentes.write_bytes(b"componentes anteriores\r\n")
    replace = Path.replace

    def publicar(temporario, destino):
        if destino == componentes:
            raise PermissionError("arquivo aberto")
        return replace(temporario, destino)

    lote = [(path, ["codigo"], [{"codigo": 1}]) for path in (matriz, componentes)]
    with monkeypatch.context() as patch:
        patch.setattr(Path, "replace", publicar)
        with pytest.raises(PermissionError, match="arquivo aberto"):
            write_csv(*lote)

    if com_anterior:
        assert matriz.read_bytes() == b"matriz anterior\r\n"
    else:
        assert not matriz.exists()
    assert componentes.read_bytes() == b"componentes anteriores\r\n"
    write_csv(*lote)
    assert matriz.read_bytes() == componentes.read_bytes() == b"codigo\n1\n"
    assert set(tmp_path.iterdir()) == {matriz, componentes}


def test_coletas_simultaneas_nao_misturam_as_saidas(write_csv, tmp_path):
    matriz = tmp_path / "curricula.csv"
    componentes = tmp_path / "curriculum_components.csv"

    def linhas():
        with pytest.raises(FileExistsError):
            write_csv((matriz, ["codigo"], [{"codigo": 2}]))
        yield {"codigo": 1}

    write_csv(
        (matriz, ["codigo"], linhas()), (componentes, ["codigo"], [{"codigo": 1}])
    )
    assert matriz.read_bytes() == componentes.read_bytes() == b"codigo\n1\n"


def test_destino_reservado_falha_antes_da_coleta(collect, tmp_path):
    destino = tmp_path / "classrooms.csv"
    collect.ensure_free(destino)
    (tmp_path / ".classrooms.csv.coleta").mkdir()

    with pytest.raises(SystemExit, match="classrooms.csv"):
        collect.ensure_free(destino)
