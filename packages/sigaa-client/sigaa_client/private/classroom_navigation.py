from bs4 import BeautifulSoup, Tag

from ..config import CLASSROOM_HOME_PATH
from ..exceptions import SigaaParseError
from ..utils.jsf import build_postback, link_params, read_form, read_viewstate
from ..utils.parse_context import capture_parse_error, html_page
from ..utils.parsing import clean_text
from .session import Session
from .topics import TOPICS_FORM_ID

MENU_FORM_ID = "formMenu"
CLASSROOM_MAIN_MENU_LABEL = "Principal"
TOPICS_LIST_BUTTON = "formAcoesTurma:visualizarAulasEmLista"
TOPICS_LIST_LINK = "formAcoesTurma:linkExibirEmLista"


def _menu_postback(
    soup: BeautifulSoup, label: str
) -> tuple[str, dict[str, str]] | None:
    form = soup.find("form", id=MENU_FORM_ID)
    if not isinstance(form, Tag):
        return None
    anchor = next(
        (link for link in soup.find_all("a") if clean_text(link) == label), None
    )
    if not isinstance(anchor, Tag):
        return None
    try:
        viewstate = read_viewstate(soup)
    except SigaaParseError:
        return None
    return build_postback(form, link_params(anchor), viewstate)


async def open_menu(
    session: Session,
    label: str,
    allow_renewal: bool,
    *,
    page: str | None = None,
) -> str:
    """Essas telas só abrem pelo item do menu da turma — GET direto dá erro."""
    postback = None
    if page is not None:
        with capture_parse_error(page):
            postback = _menu_postback(BeautifulSoup(page, "lxml"), label)
    if postback is None:
        response = await session.get(
            CLASSROOM_HOME_PATH, retry_on_renewal=False, allow_renewal=allow_renewal
        )
        with capture_parse_error(response):
            soup = BeautifulSoup(response.text, "lxml")
            anchor = next(
                (link for link in soup.find_all("a") if clean_text(link) == label), None
            )
            if not isinstance(anchor, Tag):
                raise SigaaParseError(
                    f"Item `{label}` não encontrado no menu da turma."
                )
            postback = build_postback(
                read_form(soup, MENU_FORM_ID), link_params(anchor), read_viewstate(soup)
            )
    action, payload = postback
    response = await session.post(action, data=payload, allow_renewal=allow_renewal)
    return html_page(response)


async def open_topics(
    session: Session, allow_renewal: bool, *, page: str | None = None
) -> str:
    soup = BeautifulSoup(page, "lxml") if page is not None else None
    if soup is None or soup.find("form", id=TOPICS_FORM_ID) is None:
        page = await open_menu(
            session, CLASSROOM_MAIN_MENU_LABEL, allow_renewal, page=page
        )
        soup = BeautifulSoup(page, "lxml")
    assert page is not None
    with capture_parse_error(page):
        button = soup.find(id=TOPICS_LIST_BUTTON)
        if button is None:
            return page
        anchor = soup.find(id=TOPICS_LIST_LINK)
        if not isinstance(anchor, Tag):
            raise SigaaParseError(
                "Link para exibir os tópicos em lista não encontrado."
            )
        form = button.find_parent("form")
        if not isinstance(form, Tag):
            raise SigaaParseError("Botão de tópicos em lista sem form.")
        action, payload = build_postback(
            form, link_params(anchor), read_viewstate(soup)
        )
    response = await session.post(action, data=payload, allow_renewal=allow_renewal)
    return html_page(response)
