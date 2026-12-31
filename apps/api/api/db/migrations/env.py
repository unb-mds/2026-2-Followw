import asyncio

from alembic import context
from sqlalchemy import Connection, text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from api.db import models  # noqa: F401 — registra os modelos em Base.metadata
from api.db.base import Base
from api.db.config import DatabaseSettings

# Qualquer número serve, desde que só as migrações do Followw o usem.
_LOCK_KEY = 286_2026


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        # Dois deploys ao mesmo tempo: o segundo espera e encontra tudo aplicado.
        connection.execute(text("SET LOCAL lock_timeout = '60s'"))
        connection.execute(text(f"SELECT pg_advisory_xact_lock({_LOCK_KEY})"))
        # Uma tabela em uso não pode travar o deploy (nem a fila atrás dele).
        connection.execute(text("SET LOCAL lock_timeout = '5s'"))
        context.run_migrations()


async def _connect_and_run() -> None:
    settings = DatabaseSettings()
    url = settings.migration_database_url or settings.database_url
    engine = create_async_engine(url, poolclass=NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(_run)


connection = context.config.attributes.get("connection")
if connection is None:
    asyncio.run(_connect_and_run())
else:
    _run(connection)
