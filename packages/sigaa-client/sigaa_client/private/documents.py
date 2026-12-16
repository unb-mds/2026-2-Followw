from bs4 import BeautifulSoup, Tag
from httpx import Response

from ..config import DASHBOARD_PATH, SIGAA_CHARSET
from ..exceptions import (
    DocumentUnavailable,
    MissingProfilePhoto,
    SessionRenewed,
    SigaaParseError,
)
from ..models import Transcript
from ..utils.jsf import build_menu_action, read_viewstate
from ..utils.parsing import clean_text, lookup_key
from .classrooms import GRADES_MENU_ACTION
from .print_reports import Report, printable_html
from .session import Session
from .transcript import parse_transcript

_MENU_FORM_ID = "menu:form_menu_discente"
_CERTIFICATE_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ portalDiscente.atestadoMatriculaUnb }"
)
_STUDENT_CARD_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]"
    "#{ portalDiscente.emitiCarteiraEstudantilUnb }"
)
_TRANSCRIPT_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ portalDiscente.historico }"
)
_PDF_HEADER = b"%PDF-"
_MISSING_PHOTO = "nao possui foto"


class Documents:
    def __init__(self, session: Session) -> None:
        self._session = session

    async def get_printable_report(self, report: Report, registration: str) -> str:
        """Relatório autocontido para impressão pelo navegador do aluno."""
        action = GRADES_MENU_ACTION if report == "grades" else _CERTIFICATE_ACTION
        page = await _request_document(self._session, action)
        html = (
            page.text if page.charset_encoding else page.content.decode(SIGAA_CHARSET)
        )
        return printable_html(html, report, registration)

    async def get_student_card_pdf(self) -> bytes:
        """PDF original da carteirinha estudantil do usuário autenticado."""
        return await download_student_card_pdf(self._session)

    async def get_transcript_pdf(self) -> bytes:
        """PDF original do histórico acadêmico do usuário autenticado."""
        return await _download_pdf(
            self._session, _TRANSCRIPT_MENU_ACTION, "do histórico acadêmico"
        )

    async def get_transcript(self, registration: str) -> Transcript:
        """Currículo e componentes do histórico; levanta `SigaaParseError` se for de outra matrícula."""
        return parse_transcript(await self.get_transcript_pdf(), registration)


async def download_student_card_pdf(session: Session) -> bytes:
    """Compartilhado com o RU, que lê o QR code da carteirinha."""
    return await _download_pdf(
        session, _STUDENT_CARD_MENU_ACTION, "da carteirinha estudantil"
    )


async def _request_document(session: Session, menu_action: str) -> Response:
    """Aciona um item do menu do discente, com uma retentativa pós-relogin."""
    try:
        return await _post_menu(session, menu_action, allow_renewal=True)
    except SessionRenewed:
        return await _post_menu(session, menu_action, allow_renewal=False)


async def _download_pdf(session: Session, menu_action: str, document: str) -> bytes:
    """Baixa o PDF de um item do menu do discente, com uma retentativa pós-relogin."""
    content = (await _request_document(session, menu_action)).content

    # O PDF pode vir com bytes antes do cabeçalho, o que a especificação tolera.
    if _PDF_HEADER not in content[:1024]:
        # Ex.: carteirinha sem foto no perfil volta ao portal com o motivo.
        soup = BeautifulSoup(content, "lxml")
        if messages := [clean_text(item) for item in soup.select("ul.erros li")]:
            message = " ".join(messages)
            if _MISSING_PHOTO in lookup_key(message):
                raise MissingProfilePhoto(message)
            raise DocumentUnavailable(message)
        raise SigaaParseError(f"PDF {document} não recebido do SIGAA.")
    return content


async def _post_menu(
    session: Session, menu_action: str, *, allow_renewal: bool
) -> Response:
    page = await session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
    soup = BeautifulSoup(page.text, "lxml")

    form = soup.find("form", id=_MENU_FORM_ID)
    if not isinstance(form, Tag):
        raise SigaaParseError("Menu do discente não encontrado no portal.")

    read_viewstate(form)
    action, payload = build_menu_action(form, menu_action)
    return await session.post(action, data=payload, allow_renewal=allow_renewal)
