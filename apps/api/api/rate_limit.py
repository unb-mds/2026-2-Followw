import asyncio
import hmac
import logging
import os
from dataclasses import dataclass
from ipaddress import ip_address, ip_network
from math import ceil
from time import time

from fastapi import HTTPException
from starlette._utils import get_route_path
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from api.core.config import settings
from api.crypto import derive_key
from api.logger import event
from api.redis import redis_client


@dataclass(frozen=True)
class Quota:
    allowed: bool
    # Fim da janela atual, em segundos desde a época.
    reset: int


class RateLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] == "OPTIONS":
            await self.app(scope, receive, send)
            return

        method = scope["method"]
        path = get_route_path(scope).rstrip("/")
        group, limit = _quota(method, path)
        result = await _limit(
            group,
            _bucket(_client_host(Request(scope))),
            limit,
            settings.rate_limit_window_seconds,
        )
        if result is not None and not result.allowed:
            # Sair sempre apaga os cookies; só a chamada ao SIGAA fica de fora.
            if method == "DELETE" and path == "/auth/sigaa":
                scope.setdefault("state", {})["rate_limited"] = True
            else:
                response = JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests"},
                    headers=_retry_headers(result),
                )
                await response(scope, receive, send)
                return

        await self.app(scope, receive, send)


def _quota(method: str, path: str) -> tuple[str, int]:
    return {
        ("PATCH", "/me"): ("profile-edit", 10),
        ("GET", "/me/data"): ("data-export", 10),
        ("POST", "/auth/sigaa"): ("login", settings.rate_limit_login_requests),
        ("DELETE", "/me/data"): ("login", settings.rate_limit_login_requests),
        ("POST", "/oauth/token"): (
            "oauth-refresh",
            settings.rate_limit_refresh_requests,
        ),
        ("POST", "/auth/sigaa/refresh"): (
            "refresh",
            settings.rate_limit_refresh_requests,
        ),
    }.get((method, path), ("api", settings.rate_limit_requests))


async def limit_registration(registration: str) -> None:
    """Cota de tentativas por matrícula, de qualquer IP, além da cota de login do IP."""
    result = await _limit(
        "registration",
        registration,
        settings.rate_limit_registration_requests,
        settings.rate_limit_registration_window_seconds,
    )
    if result is not None and not result.allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many requests",
            headers=_retry_headers(result),
        )


def _retry_headers(result: Quota) -> dict[str, str]:
    return {
        "Retry-After": str(max(1, ceil(result.reset - time()))),
        "Cache-Control": "no-store",
    }


async def _limit(group: str, key: str, limit: int, window: int) -> Quota | None:
    """Janela fixa: um contador por janela, que expira junto com ela."""
    try:
        redis = redis_client()
        if redis is None:
            return None

        identifier = hmac.digest(
            derive_key("followw:rate-limit"), key.encode(), "sha256"
        ).hex()
        bucket = int(time()) // window
        counter = (
            f"followw:{settings.environment}:rate-limit:{group}:{identifier}:{bucket}"
        )
        async with asyncio.timeout(settings.redis_timeout_seconds):
            async with redis.pipeline(transaction=True) as pipe:
                count, _ = (
                    await pipe.incr(counter).expire(counter, window, nx=True).execute()
                )
        return Quota(allowed=count <= limit, reset=(bucket + 1) * window)
    except Exception as error:  # noqa: BLE001 — Redis é opcional.
        event(
            "rate_limit.unavailable",
            level=logging.WARNING,
            error_type=type(error).__name__,
        )
        return None


def _bucket(host: str) -> str:
    try:
        address = ip_address(host)
    except ValueError:
        return host
    # Um cliente IPv6 controla o /64 inteiro.
    if address.version == 6:
        return str(address.ipv4_mapped or ip_network(f"{address}/64", strict=False))
    return str(address)


def _client_host(request: Request) -> str:
    host = request.client.host if request.client else "unknown"
    # Só a Vercel sobrescreve este cabeçalho; fora dela, confie no servidor ASGI.
    if os.environ.get("VERCEL") == "1":
        host = request.headers.get("x-vercel-forwarded-for", host).split(",")[0].strip()

    secret = settings.rate_limit_secret_key
    forwarded = request.headers.get("x-followw-client")
    signature = request.headers.get("x-followw-client-signature")
    if not secret or not forwarded or not signature:
        return host

    expected = hmac.digest(
        secret.encode(), f"followw:rate-limit:{forwarded}".encode(), "sha256"
    ).hex()
    try:
        timestamp, _, address = forwarded.partition(":")
        if (
            hmac.compare_digest(signature.encode(), expected.encode())
            and abs(time() - int(timestamp)) <= 60
        ):
            host = str(ip_address(address))
    except ValueError, OverflowError:
        pass
    return host


async def limit_profile_edits(registration: str) -> None:
    result = await _limit("profile-edit-account", registration, 5, 60)
    if result is not None and not result.allowed:
        raise HTTPException(429, "Too many requests", headers=_retry_headers(result))


async def limit_evaluation_writes(registration: str) -> None:
    result = await _limit("evaluation-write-account", registration, 6, 60)
    if result is not None and not result.allowed:
        raise HTTPException(429, "Too many requests", headers=_retry_headers(result))


async def limit_data_export(registration: str) -> None:
    result = await _limit("data-export-account", registration, 5, 60)
    if result is not None and not result.allowed:
        raise HTTPException(429, "Too many requests", headers=_retry_headers(result))
