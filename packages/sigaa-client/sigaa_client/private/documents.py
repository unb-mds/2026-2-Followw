from bs4 import BeautifulSoup

from ..exceptions import (
    DocumentUnavailable,
    MissingProfilePhoto,
    SigaaParseError,
)
from ..models import Transcript
from ..utils.parse_context import attach_parse_context, capture_parse_error, parse_html
from ..utils.parsing import clean_text, lookup_key
from .grades import GRADES_MENU_ACTION, GRADES_REPORT_TITLE
from .menu import open_menu
from .printable import printable_html
from .session import Session
from .transcript import parse_transcript

_CERTIFICATE_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ portalDiscente.atestadoMatriculaUnb }"
)
_CERTIFICATE_TITLE = "Atestado de Matrícula"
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

    async def get_student_card_pdf(self) -> bytes:
        """PDF original da carteirinha estudantil do usuário autenticado."""
        return await download_student_card_pdf(self._session)

    async def get_transcript_pdf(self) -> bytes:
        """PDF original do histórico acadêmico do usuário autenticado."""
        return await _download_pdf(
            self._session, _TRANSCRIPT_MENU_ACTION, "do histórico acadêmico"
        )

    async def get_enrollment_certificate_html(self, registration: str) -> str:
        """Atestado de matrícula para visualizar e imprimir no navegador."""
        return await _open_report(
            self._session, _CERTIFICATE_MENU_ACTION, _CERTIFICATE_TITLE, registration
        )

    async def get_grades_html(self, registration: str) -> str:
        """Relatório de notas para visualizar e imprimir no navegador."""
        return await _open_report(
            self._session, GRADES_MENU_ACTION, GRADES_REPORT_TITLE, registration
        )

    async def get_transcript(self, registration: str) -> Transcript:
        """Currículo e componentes do histórico; levanta `SigaaParseError` se for de outra matrícula."""
        return parse_transcript(await self.get_transcript_pdf(), registration)


async def download_student_card_pdf(session: Session) -> bytes:
    """Compartilhado com o RU, que lê o QR code da carteirinha."""
    return await _download_pdf(
        session, _STUDENT_CARD_MENU_ACTION, "da carteirinha estudantil"
    )


async def _open_report(
    session: Session, menu_action: str, title: str, registration: str
) -> str:
    response = await open_menu(session, menu_action)
    with capture_parse_error(response):
        page = parse_html(response)
        if messages := [
            text for item in page.select("ul.erros li") if (text := clean_text(item))
        ]:
            raise DocumentUnavailable(" ".join(messages))
        if lookup_key(title) not in {
            lookup_key(clean_text(heading)) for heading in page.find_all("h3")
        }:
            raise SigaaParseError(f"Relatório `{title}` não recebido do SIGAA.")
        return printable_html(page, registration)


async def _download_pdf(session: Session, menu_action: str, document: str) -> bytes:
    """Baixa o PDF de um item do menu do discente."""
    response = await open_menu(session, menu_action)
    content = response.content
    # O PDF pode vir com bytes antes do cabeçalho, o que a especificação tolera.
    if _PDF_HEADER not in content[:1024]:
        # Ex.: carteirinha sem foto no perfil volta ao portal com o motivo.
        soup = BeautifulSoup(content, "lxml")
        if messages := [clean_text(item) for item in soup.select("ul.erros li")]:
            message = " ".join(messages)
            if _MISSING_PHOTO in lookup_key(message):
                raise MissingProfilePhoto(message)
            raise DocumentUnavailable(message)
        raise attach_parse_context(
            SigaaParseError(f"PDF {document} não recebido do SIGAA."), response
        )
    return content
