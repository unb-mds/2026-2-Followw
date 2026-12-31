from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    """Só o que `db-migrate` e `db-seed` precisam, sem os segredos da API."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"), extra="ignore", hide_input_in_errors=True
    )

    database_url: str
    # Role que pode alterar o esquema; sem ela, usa a da API.
    migration_database_url: str | None = None
