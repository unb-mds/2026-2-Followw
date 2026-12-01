import asyncio
import re
from datetime import date, timedelta
from typing import NamedTuple
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from ..config import RU_CAMPUS_URLS, RU_MENU_URL
from ..exceptions import UnbParseError
from ..utils.http import fetch_file, fetch_page
from ..utils.parsing import lookup_key
from .models import Campus, DailyMenu
from .pdf import parse_menu

# Na página central, cada campus é `<h3>Cardápio {campus}</h3>`.
# Na página dedicada do campus, os links vêm sob `<h2>Confira o cardápio da semana:</h2>`.
_HEADING_PREFIX = "Cardápio"
_CAMPUS_HEADING = "Confira o cardápio da semana"
_HEADING_TAGS = ("h1", "h2", "h3", "h4")
_DATE_RANGE_RE = re.compile(
    r"(\d{1,2}/\d{1,2}/\d{4})\s*[aà]\s*(\d{1,2}/\d{1,2}/\d{4})", re.IGNORECASE
)


class _MenuLink(NamedTuple):
    url: str
    days: tuple[date, ...]


class Restaurant:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def get_menu(self, campus: Campus | str) -> tuple[DailyMenu, ...]:
        """Cardápio de todos os dias publicados para o campus, em ordem de data.

        Custa dois GETs das páginas do RU + um GET por PDF distinto (em paralelo).
        """
        resolved = Campus(campus)
        sources = (
            (RU_MENU_URL, f"{_HEADING_PREFIX} {resolved}"),
            (RU_CAMPUS_URLS[resolved], _CAMPUS_HEADING),
        )
        pages = await asyncio.gather(
            *(fetch_page(self._http, url) for url, _ in sources)
        )
        links = _merge_links(
            *(
                _section_links(page, url, heading)
                for page, (url, heading) in zip(pages, sources, strict=True)
            )
        )

        pdfs = await asyncio.gather(
            *(fetch_file(self._http, link.url) for link in links)
        )
        # Parse de PDF é CPU-bound: fora do event loop.
        weeks = await asyncio.gather(
            *(asyncio.to_thread(parse_menu, pdf) for pdf in pdfs)
        )

        # Página dedicada vem por último e vence em caso de datas repetidas.
        days = {}
        for link, week in zip(links, weeks, strict=True):
            link_days = set(link.days)
            if any(menu.date in link_days for menu in week):
                days.update({day: DailyMenu(date=day) for day in link.days})
            days.update({menu.date: menu for menu in week})
        return tuple(days[day] for day in sorted(days))


def _merge_links(*groups: list[_MenuLink]) -> list[_MenuLink]:
    by_url: dict[str, _MenuLink] = {}
    for group in groups:
        for link in group:
            by_url.pop(link.url, None)
            by_url[link.url] = link
    return list(by_url.values())


def _section_links(
    page: BeautifulSoup,
    base_url: str,
    heading: str,
) -> list[_MenuLink]:
    target = lookup_key(heading).rstrip(":")
    found = in_section = False
    links = []

    for node in page.find_all([*_HEADING_TAGS, "a"]):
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
