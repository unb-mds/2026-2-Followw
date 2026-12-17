import asyncio
import logging
from typing import Literal

import httpx
from fastapi import HTTPException
from sigaa_client import (
    AuthenticationFailed,
    DocumentUnavailable,
    SessionExpired,
    SigaaParseError,
)

from api.logger import error_fields, event, operation
from api.pdf import render_pdf
from api.rate_limit import limit_report_prints
from api.sigaa import SigaaConnection

Report = Literal["enrollment-certificate", "grades"]


def _sigaa_report_reason(error: BaseException) -> str:
    if isinstance(error, asyncio.CancelledError):
        return "client_cancelled"
    if isinstance(error, DocumentUnavailable):
        return "sigaa_refused"
    if isinstance(error, AuthenticationFailed):
        return "sigaa_auth_failed"
    if isinstance(error, SessionExpired):
        return "sigaa_session_expired"
    if isinstance(error, SigaaParseError):
        return "sigaa_parse_error"
    if isinstance(error, (TimeoutError, httpx.TimeoutException)):
        return "sigaa_timeout"
    if isinstance(error, (httpx.ConnectError, OSError)):
        return "sigaa_unreachable"
    if isinstance(error, httpx.HTTPStatusError):
        return "sigaa_http_error"
    return "sigaa_error"


async def _load(connection: SigaaConnection, document: Report) -> str:
    try:
        with operation("report.sigaa", document=document):
            client = await connection.client()
            try:
                if document == "grades":
                    return await client.documents.get_grades_html(
                        connection.registration
                    )
                return await client.documents.get_enrollment_certificate_html(
                    connection.registration
                )
            finally:
                connection.release_navigation()
    except (Exception, asyncio.CancelledError) as error:
        event(
            "report.failed",
            level=logging.WARNING,
            document=document,
            reason=_sigaa_report_reason(error),
            stage="sigaa",
            **error_fields(error),
        )
        raise


async def report_pdf(connection: SigaaConnection, document: Report) -> bytes:
    try:
        await limit_report_prints(connection.registration)
    except HTTPException as error:
        if error.status_code == 429:
            event(
                "report.failed",
                level=logging.WARNING,
                document=document,
                reason="rate_limited",
                stage="rate_limit",
            )
        raise
    return await render_pdf(lambda: _load(connection, document), document=document)
