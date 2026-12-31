import os
import subprocess
import sys

import pytest
from sqlalchemy import inspect

from api.db.base import Base


@pytest.fixture
def db_migrate(banco_vazio, tmp_path):
    """Inicia o comando como no deploy: outro processo, só com o endereço do banco."""
    url = banco_vazio.url.set(drivername="postgresql+asyncpg")
    # Do sistema, só o necessário para o Python abrir (SYSTEMROOT é do Windows).
    env = {k: os.environ[k] for k in ("PATH", "SYSTEMROOT") if k in os.environ}
    env["DATABASE_URL"] = url.render_as_string(hide_password=False)

    def start():
        return subprocess.Popen(
            [
                sys.executable,
                "-c",
                "from api.db.migrations import db_migrate; db_migrate()",
            ],
            env=env,
            cwd=tmp_path,  # longe do `.env` do projeto
            stderr=subprocess.PIPE,
            text=True,
        )

    return start


def test_dois_deploys_ao_mesmo_tempo_nao_se_atrapalham(banco_vazio, db_migrate):
    processes = [db_migrate(), db_migrate()]
    errors = [process.communicate(timeout=60)[1] for process in processes]

    assert [process.returncode for process in processes] == [0, 0], errors
    tables = set(inspect(banco_vazio).get_table_names())
    assert tables == {*Base.metadata.tables, "alembic_version"}
