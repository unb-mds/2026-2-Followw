import re
from urllib.parse import urlsplit, urlunsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from redis.asyncio.connection import parse_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"), extra="ignore", hide_input_in_errors=True
    )

    environment: str = "development"
    docs_url: str = "https://docs.followw.app"

    cors_origins: list[str] = ["https://followw.app"]

    database_url: str

    # Deriva as chaves que cifram os cookies (JWE) e assinam as chaves internas.
    jwt_secret_key: str = Field(min_length=32)
    oauth_secret_key: str = Field(min_length=32)
    access_token_expire_minutes: int = 40
    refresh_token_expire_minutes: int = 60 * 24 * 14  # 14 days

    # Login em contas com mais de um vínculo no SIGAA; desligado por padrão.
    multiple_links_enabled: bool = False
    # Com um só vínculo de aluno, entra nele sem perguntar.
    multiple_links_auto_select: bool = True
    # O que aparece na escolha.
    multiple_links_show_unsupported: bool = True
    multiple_links_show_inactive: bool = True

    # URL pública da API, que o DPoP do OAuth confere.
    public_url: str

    # CDN dos arquivos públicos (R2), como os SVGs dos emblemas.
    cdn_url: str = "https://cdn.followw.app"

    # redis:// ou rediss:// (TLS); sem ela, rate limit e deduplicação dos jobs ficam desligados.
    redis_url: str | None = None
    redis_timeout_seconds: float = Field(default=1, gt=0, allow_inf_nan=False)

    # Cotas por IP em janela fixa; login tem uma cota própria, mais restrita.
    rate_limit_requests: int = Field(default=600, gt=0)
    rate_limit_login_requests: int = Field(default=30, gt=0)
    rate_limit_window_seconds: int = Field(default=60, gt=0)
    # Refresh abre o app e pode vir de muitos alunos atrás do mesmo NAT.
    rate_limit_refresh_requests: int = Field(default=120, gt=0)
    # Tentativas de login por matrícula, de qualquer IP.
    rate_limit_registration_requests: int = Field(default=10, gt=0)
    rate_limit_registration_window_seconds: int = Field(default=600, gt=0)
    # Assina o IP original que o SSR encaminha; sem ele, o encaminhamento é ignorado.
    rate_limit_secret_key: str | None = Field(default=None, min_length=32)

    @model_validator(mode="after")
    def _distinct_oauth_key(self):
        if self.oauth_secret_key == self.jwt_secret_key:
            raise ValueError(
                "OAUTH_SECRET_KEY precisa ser diferente de JWT_SECRET_KEY."
            )
        return self

    @field_validator("public_url")
    @classmethod
    def _absolute_url(cls, value: str) -> str:
        # Ex.: SERVICE_URL_WEB vazio no compose vira "/api" ou com barra final vira "//api".
        parts = urlsplit(value)
        if parts.scheme not in {"http", "https"} or not parts.netloc:
            raise ValueError("PUBLIC_URL precisa ser uma URL absoluta (http/https).")
        path = re.sub(r"/+", "/", parts.path).rstrip("/")
        return urlunsplit((parts.scheme, parts.netloc, path, "", ""))

    @field_validator("cors_origins")
    @classmethod
    def _normalize_cors_origins(cls, origins: list[str]) -> list[str]:
        return [origin.rstrip("/") for origin in origins]

    @field_validator("redis_url", "rate_limit_secret_key", mode="before")
    @classmethod
    def _empty_as_none(cls, value: str | None) -> str | None:
        return value or None

    @field_validator("redis_url")
    @classmethod
    def _valid_redis_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            parsed = parse_url(value)
        except ValueError:
            raise ValueError(
                "REDIS_URL inválida. Confira o esquema, a porta e as opções."
            ) from None
        if not parsed.get("host") and not parsed.get("path"):
            raise ValueError(
                "REDIS_URL precisa informar o host (ou caminho em unix://)."
            )
        return value


settings = Settings()
