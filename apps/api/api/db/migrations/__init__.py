import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Connection

_API_DIR = Path(__file__).parents[3]


def alembic_config(connection: Connection | None = None) -> Config:
    """A configuração do `pyproject.toml`; com `connection`, usa o banco dela."""
    config = Config(toml_file=_API_DIR / "pyproject.toml")
    config.attributes["connection"] = connection
    return config


def db_migrate() -> None:
    # O log do deploy mostra cada migração aplicada.
    logging.basicConfig(format="%(message)s")
    logging.getLogger("alembic.runtime.migration").setLevel(logging.INFO)
    command.upgrade(alembic_config(), "head")
