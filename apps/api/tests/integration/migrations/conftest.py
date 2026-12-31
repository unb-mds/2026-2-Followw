from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text

from api.db.migrations import alembic_config


@pytest.fixture
def banco_vazio(postgres):
    """Um banco só do teste, no mesmo container, sem nenhuma tabela."""
    name = f"migracao_{uuid4().hex}"
    admin = postgres.execution_options(isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(postgres.url.set(database=name))
    yield engine
    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))


@pytest.fixture
def alembic(banco_vazio):
    """Roda um comando do Alembic no banco do teste."""

    def run(command, *args, **kwargs):
        with banco_vazio.begin() as conn:
            return command(alembic_config(conn), *args, **kwargs)

    return run
