"""Tela "Escolha seu vínculo para operar o sistema" (`/sigaa/vinculos.jsf`)."""

from bs4 import BeautifulSoup, Tag

from ..config import LINK_CHOICE_PATH
from ..exceptions import SigaaParseError
from ..models import AcademicLink
from ..utils.parsing import clean_text

LINKS_MARKER = "tabela-selecao-vinculo"


def parse_links(html: str) -> list[AcademicLink]:
    soup = BeautifulSoup(html, "lxml")
    links: list[AcademicLink] = []
    for row in soup.select(f"table.{LINKS_MARKER} tr"):
        anchor = next(
            (
                a
                for a in row.find_all("a", href=True)
                if LINK_CHOICE_PATH in str(a["href"]) and "vinculo=" in str(a["href"])
            ),
            None,
        )
        if not isinstance(anchor, Tag):
            continue
        texts = [text for cell in row.find_all("td") if (text := clean_text(cell))]
        registration = next((text for text in texts if text.isdigit()), None)
        rest = [text for text in texts if text != registration]
        href = str(anchor["href"])
        number = href.partition("vinculo=")[2].partition("&")[0]
        links.append(
            AcademicLink(
                # a matrícula não muda de posição quando surge um vínculo novo
                id=registration or number,
                kind=rest[0] if rest else "Vínculo",
                registration=registration,
                description=" · ".join(rest[1:]).removeprefix("Curso: "),
                active="inativo" not in row.get("class", []),
                path=href,
            )
        )
    if not links:
        raise SigaaParseError("Tela de vínculos sem nenhum vínculo reconhecido.")
    return links
