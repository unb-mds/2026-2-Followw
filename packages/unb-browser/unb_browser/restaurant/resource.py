import asyncio
import re
from datetime import date, datetime, timedelta, timezone
from typing import NamedTuple
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from ..campus import Campus
from ..config import RU_CAMPUS_URLS, RU_MENU_URL
from ..exceptions import UnbBrowserError, UnbParseError
from ..utils.http import fetch_file, fetch_page
from ..utils.parsing import lookup_key
from .models import DailyMenu
from .pdf import parse_menu

# Na página central, cada campus é `<h3>Cardápio {campus}</h3>`.
# Na página dedicada do campus, os links vêm sob `<h2>Confira o cardápio da semana:</h2>`.
_HEADING_PREFIX = "Cardápio"
_CAMPUS_HEADING = "Confira o cardápio da semana"
_HEADING_TAGS = ("h1", "h2", "h3", "h4")
_DATE_RANGE_RE = re.compile(
    r"(\d{1,2}/\d{1,2}/\d{4})\s*[aà]\s*(\d{1,2}/\d{1,2}/\d{4})", re.IGNORECASE
)


_BRASILIA = timezone(timedelta(hours=-3))


class _MenuLink(NamedTuple):
    url: str
    days: tuple[date, ...]


def _today() -> date:
    return datetime.now(_BRASILIA).date()


class Restaurant:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def get_menu(self, campus: Campus | str) -> tuple[DailyMenu, ...]:
        """Cardápio de todos os dias publicados para o campus, em ordem de data.

        Custa um GET da página central + um GET por PDF (em paralelo). A página dedicada do
        campus só é lida se a central falhar ou não cobrir de hoje em diante.
        """
        resolved = Campus(campus)
        parsed: dict[str, tuple[DailyMenu, ...]] = {}
        days: dict[date, DailyMenu] = {}
        central_error: UnbBrowserError | httpx.HTTPError | None = None
        try:
            days = await self._read_source(
                RU_MENU_URL, f"{_HEADING_PREFIX} {resolved}", parsed, ("h3",)
            )
        except (UnbBrowserError, httpx.HTTPError) as error:
            central_error = error

        if not days or max(days) < _today():
            try:
                # A página dedicada vence em caso de datas repetidas.
                days |= await self._read_source(
                    RU_CAMPUS_URLS[resolved], _CAMPUS_HEADING, parsed, _HEADING_TAGS
                )
            except UnbBrowserError, httpx.HTTPError:
                if central_error:
                    raise central_error from None
        if not days and central_error:
            raise central_error
        return tuple(days[day] for day in sorted(days))

    async def _read_source(
        self,
        url: str,
        heading: str,
        parsed: dict[str, tuple[DailyMenu, ...]],
        heading_tags: tuple[str, ...],
    ) -> dict[date, DailyMenu]:
        page = await fetch_page(self._http, url)
        links = _section_links(page, url, heading, heading_tags)

        missing = [
            u for u in dict.fromkeys(link.url for link in links) if u not in parsed
        ]
        pdfs = await asyncio.gather(*(fetch_file(self._http, u) for u in missing))
        # Parse de PDF é CPU-bound: fora do event loop.
        weeks = await asyncio.gather(
            *(asyncio.to_thread(parse_menu, pdf) for pdf in pdfs)
        )
        parsed.update(zip(missing, weeks, strict=True))

        days = {}
        for link in links:
            week = parsed[link.url]
            link_days = set(link.days)
            if any(menu.date in link_days for menu in week):
                days.update({day: DailyMenu(date=day) for day in link.days})
            days.update({menu.date: menu for menu in week})
        return days


def _section_links(
    page: BeautifulSoup,
    base_url: str,
    heading: str,
    heading_tags: tuple[str, ...],
) -> list[_MenuLink]:
    target = lookup_key(heading).rstrip(":")
    found = in_section = False
    links = []

    for node in page.find_all([*heading_tags, "a"]):
        if node.name != "a":
            in_section = lookup_key(node.get_text()).rstrip(":") == target
            found = found or in_section
            continue

        href = node.get("href")
        if in_section and isinstance(href, str) and href.lower().endswith(".pdf"):
            links.append(
                _MenuLink(urljoin(base_url, href), _menu_days(node.get_text()))
            )

    if not found:
        raise UnbParseError(f"Seção `{heading}` não encontrada na página do RU.")
    return links


def _menu_days(title: str) -> tuple[date, ...]:
    match = _DATE_RANGE_RE.search(title)
    if match is None:
        return ()
    try:
        start, end = (date.strptime(value, "%d/%m/%Y") for value in match.groups())
    except ValueError as error:
        raise UnbParseError(
            f"Período `{title}` inválido no link do cardápio do RU."
        ) from error
    if start > end:
        raise UnbParseError(f"Período `{title}` invertido no link do cardápio do RU.")
    return tuple(
        start + timedelta(days=offset) for offset in range((end - start).days + 1)
    )
