from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text

from api.db.base import Base
from api.db.migrations import alembic_config

from .helpers import enums_do_banco, enums_dos_modelos


def test_banco_vazio_recebe_todas_as_tabelas(banco_vazio, alembic):
    alembic(command.upgrade, "head")

    tables = set(inspect(banco_vazio).get_table_names())
    assert tables == {*Base.metadata.tables, "alembic_version"}


def test_migracoes_acompanham_os_modelos(alembic):
    alembic(command.upgrade, "head")

    # Falha com a diferença; crie a migração com `alembic revision --autogenerate`.
    alembic(command.check)


def test_valores_dos_enums_acompanham_os_modelos(banco_vazio, alembic):
    # O `alembic check` não compara os valores de um enum que já existe.
    alembic(command.upgrade, "head")

    with banco_vazio.connect() as conn:
        assert enums_do_banco(conn) == enums_dos_modelos()


def test_existe_um_unico_head():
    assert len(ScriptDirectory.from_config(alembic_config()).get_heads()) == 1


def test_repetir_nao_muda_nada(banco_vazio, alembic):
    alembic(command.upgrade, "head")
    with banco_vazio.begin() as conn:
        conn.execute(text("INSERT INTO units (id, name) VALUES (1, 'FCTE')"))

    alembic(command.upgrade, "head")

    with banco_vazio.connect() as conn:
        assert conn.scalar(text("SELECT name FROM units")) == "FCTE"


def test_volta_ao_banco_vazio(banco_vazio, alembic):
    alembic(command.upgrade, "head")

    alembic(command.downgrade, "base")

    assert inspect(banco_vazio).get_table_names() == ["alembic_version"]
    with banco_vazio.connect() as conn:
        assert enums_do_banco(conn) == {}
