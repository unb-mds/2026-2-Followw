import json
import logging
import os
from http.cookies import SimpleCookie

import pytest
from sigaa_client import Credentials

# O `Settings` é instanciado no import de `api.core.config`, então as variáveis
# precisam existir antes de qualquer teste importar a app.
os.environ["ENVIRONMENT"] = "testing"
os.environ["CORS_ORIGINS"] = '["https://followw.app"]'
os.environ["DATABASE_URL"] = (
    "postgresql+asyncpg://postgres:postgres@localhost:5432/followw_test"
)
os.environ["JWT_SECRET_KEY"] = "chave-de-teste-nao-usar-em-producao"
os.environ["OAUTH_SECRET_KEY"] = "chave-oauth-exclusiva-para-os-testes"
os.environ["PUBLIC_URL"] = "https://api.followw.test"

os.environ["REDIS_URL"] = ""


@pytest.fixture
def caplog(caplog):
    logger = logging.getLogger("followw")
    logger.addHandler(caplog.handler)
    try:
        yield caplog
    finally:
        logger.removeHandler(caplog.handler)


@pytest.fixture
def eventos(caplog):
    def filtrar(nome, **campos):
        logs = (json.loads(r.message) for r in caplog.records if r.name == "followw")
        return [
            log
            for log in logs
            if log["event"] == nome and campos.items() <= log.items()
        ]

    return filtrar


@pytest.fixture(autouse=True)
async def fecha_pool_do_sigaa():
    yield
    from api.sigaa_transport import close_sigaa_transport

    await close_sigaa_transport()


@pytest.fixture(autouse=True)
def hoje(monkeypatch):
    """Fixa o dia do calendário acadêmico: 2026.2 entre a matrícula extraordinária e
    o fim do trancamento geral. Chame com outra data (ou data e hora) para mudar o dia."""
    from datetime import date, datetime
    from zoneinfo import ZoneInfo

    from api.academic_calendar import local_date

    def _set(day: date | datetime) -> None:
        if not isinstance(day, datetime):
            day = datetime.combine(day, datetime.min.time())
        at = day.replace(tzinfo=ZoneInfo("America/Sao_Paulo"))
        monkeypatch.setattr("api.academic_calendar.now", lambda: at)
        # O cache grava com o relógio real, que pode já ter passado do dia fixado.
        monkeypatch.setattr(
            "api.academic_calendar.local_date",
            lambda synced_at: min(local_date(synced_at), at.date()),
        )

    _set(date(2026, 9, 22))
    return _set


@pytest.fixture
def cookies():
    """Monta os cookies de sessão como a própria app os emitiria."""
    # Importado aqui dentro: `api.core.config` lê o ambiente já no import.
    from datetime import UTC, datetime
    from uuid import uuid4

    from fastapi import Response

    from api.cookies import set_access_cookie, set_refresh_cookie

    def _build(
        *,
        access: str | None = None,
        refresh: Credentials | None = None,
        started_at: datetime | None = None,
    ) -> dict[str, str]:
        response = Response()
        if access is not None:
            login = refresh.registration if refresh else "251000000"
            set_access_cookie(response, access, login)
        if refresh is not None:
            set_refresh_cookie(
                response, refresh, str(uuid4()), started_at or datetime.now(UTC)
            )
        return {nome: morsel.value for nome, morsel in _carregar(response).items()}

    return _build


def _carregar(response) -> SimpleCookie:
    headers = response.headers
    # `Response` do Starlette expõe `getlist`; o do httpx, `get_list`.
    brutos = (
        headers.get_list("set-cookie")
        if hasattr(headers, "get_list")
        else headers.getlist("set-cookie")
    )

    jar = SimpleCookie()
    for header in brutos:
        jar.load(header)
    return jar


@pytest.fixture
def ler_cookies():
    """Lê os `Set-Cookie` de uma resposta como um jar, com atributos e tudo."""
    return _carregar
