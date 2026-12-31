import pytest
from alembic import command
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from api.db.base import Base

INICIAL = "0001"


@pytest.fixture
def banco_antigo(banco_vazio):
    """Como o de produção: criado pelo `db-init`, com dados e sem versão."""
    with banco_vazio.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
        Base.metadata.create_all(conn)
        conn.execute(
            text(
                "INSERT INTO users (id, name, level, settings)"
                " VALUES (gen_random_uuid(), 'Estudante', 'Graduação', '{}')"
            )
        )
    return banco_vazio


def test_banco_existente_e_adotado_sem_perder_dados(banco_antigo, alembic):
    alembic(command.stamp, INICIAL)

    alembic(command.upgrade, "head")

    alembic(command.check)
    with banco_antigo.connect() as conn:
        assert conn.scalar(text("SELECT name FROM users")) == "Estudante"


def test_sem_o_registro_inicial_falha_sem_mexer_no_banco(banco_antigo, alembic):
    with pytest.raises(ProgrammingError, match="already exists"):
        alembic(command.upgrade, "head")

    with banco_antigo.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM users")) == 1
        assert conn.scalar(text("SELECT to_regclass('alembic_version')")) is None
