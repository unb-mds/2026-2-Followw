"""Preserva o HTML bruto e os metadados HTTP da resposta ao ocorrer `SigaaParseError`."""

from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Self

import httpx
from bs4 import BeautifulSoup

from ..exceptions import SigaaParseError


@dataclass(frozen=True, slots=True)
class ResponseContext:
    html: str | None = None
    method: str | None = None
    url: str | None = None
    status_code: int | None = None


class HtmlPage(str):
    """HTML bruto acompanhado dos metadados da resposta HTTP original."""

    response_context: ResponseContext

    def __new__(cls, html: str, context: ResponseContext) -> Self:
        page = super().__new__(cls, html)
        page.response_context = context
        return page


class HtmlSoup(BeautifulSoup):
    """Árvore BeautifulSoup que preserva o contexto da resposta HTTP original."""

    response_context: ResponseContext

    def __init__(self, html: str, context: ResponseContext) -> None:
        super().__init__(html, "lxml")
        self.response_context = context


type ParseSource = (
    httpx.Response | HtmlPage | HtmlSoup | ResponseContext | BeautifulSoup | str | None
)


def extract_context(
    source: ParseSource, *, include_html: bool = True
) -> ResponseContext | None:
    if source is None:
        return None
    if isinstance(source, ResponseContext):
        return (
            source
            if include_html
            else ResponseContext(
                html=None,
                method=source.method,
                url=source.url,
                status_code=source.status_code,
            )
        )
    if isinstance(source, (HtmlPage, HtmlSoup)):
        return extract_context(source.response_context, include_html=include_html)
    if isinstance(source, httpx.Response):
        try:
            request = source.request
        except RuntimeError:
            method = None
            url = None
        else:
            method = str(request.method)
            url = str(source.url)
        html: str | None = None
        if include_html:
            try:
                html = source.text
            except httpx.ResponseNotRead:
                html = None
        return ResponseContext(
            html=html,
            method=method,
            url=url,
            status_code=source.status_code,
        )
    if isinstance(source, str):
        return ResponseContext(html=source if include_html else None)
    return None


def html_page(response: httpx.Response) -> HtmlPage:
    context = extract_context(response)
    assert context is not None
    return HtmlPage(response.text, context)


def parse_html(source: httpx.Response | HtmlPage | str) -> HtmlSoup:
    context = extract_context(source)
    assert context is not None
    raw = source.text if isinstance(source, httpx.Response) else str(source)
    return HtmlSoup(raw, context)


def attach_parse_context(
    error: SigaaParseError,
    source: ParseSource,
    *,
    include_html: bool = True,
) -> SigaaParseError:
    # Mantém o contexto mais interno já capturado para não sobrescrever a página real.
    if error.html is not None or error.url is not None or error.status_code is not None:
        return error
    context = extract_context(source, include_html=include_html)
    if context is None:
        return error
    error.html = context.html
    error.method = context.method
    error.url = context.url
    error.status_code = context.status_code
    return error


@contextmanager
def capture_parse_error(
    source: ParseSource, *, include_html: bool = True
) -> Iterator[None]:
    try:
        yield
    except SigaaParseError as error:
        attach_parse_context(error, source, include_html=include_html)
        raise
