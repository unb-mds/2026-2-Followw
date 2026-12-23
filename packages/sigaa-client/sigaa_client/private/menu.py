import httpx

from ..config import DASHBOARD_PATH
from ..exceptions import SessionRenewed
from ..utils.jsf import build_menu_action, read_form, read_viewstate
from ..utils.parse_context import capture_parse_error, parse_html
from .session import Session

_MENU_FORM = "menu:form_menu_discente"


async def open_menu(session: Session, menu_action: str) -> httpx.Response:
    """Aciona um item do menu do discente, com uma retentativa pós-relogin."""
    try:
        return await _post_menu(session, menu_action, allow_renewal=True)
    except SessionRenewed:
        return await _post_menu(session, menu_action, allow_renewal=False)


async def _post_menu(
    session: Session, menu_action: str, *, allow_renewal: bool
) -> httpx.Response:
    dashboard = await session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
    with capture_parse_error(dashboard):
        form = read_form(parse_html(dashboard), _MENU_FORM)
        read_viewstate(form)
        action, payload = build_menu_action(form, menu_action)
    return await session.post(action, data=payload, allow_renewal=allow_renewal)
