import re

from bs4 import BeautifulSoup, Tag

from ..exceptions import (
    EnrollmentNotFound,
    EnrollmentProcessing,
    EnrollmentRejected,
    EnrollmentUnavailable,
    SigaaParseError,
)
from ..exceptions import EnrollmentRejectionReason as Reason
from ..models import EnrollmentReceipt, EnrollmentReceiptClassroom
from ..utils.parse_context import HtmlSoup, capture_parse_error, parse_html
from ..utils.parsing import clean_text, lookup_key
from .menu import open_menu
from .printable import printable_html
from .session import Session

_ENROLLMENT_RECEIPT_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]"
    "#{ matriculaGraduacao.verComprovanteSolicitacoes}"
)

_RECEIPT_NUMBER_RE = re.compile(r"N[°º]\s*([0-9]+)")
_SEMESTER_RE = re.compile(r"\b(\d{4}\.\d)\b")
_RECEIPT_COMPONENT_RE = re.compile(
    r"^(?P<code>[A-Z0-9]+)\s*-\s*(?P<name>.+?)(?:\s*-\s*(?P<hours>\d+)h)?"
    r"(?:\s*\((?P<tag>[^)]+)\))?$"
)
_RECEIPT_TURMA_RE = re.compile(r"^(?:Turma\s+)?(.+)$", re.IGNORECASE)
_ID_TURMA_RE = re.compile(r"idTurma=(\d+)")
# Textos do SIGAA normalizados por `lookup_key`, sem o ponto final.
_REJECTIONS = {
    "voce ja cursou uma turma de ferias no periodo": Reason.VACATION_ALREADY_TAKEN,
    "reservada para matrizes curriculares": Reason.RESERVED_CLASSROOM,
    "ja solicitou matricula nesta turma": Reason.ALREADY_REQUESTED,
    "choque de horarios": Reason.SCHEDULE_CONFLICT,
    "nao possui os pre-requisitos": Reason.MISSING_PREREQUISITE,
    "necessario aceitar os termos": Reason.TERMS_NOT_ACCEPTED,
    "dados incorretos": Reason.INVALID_CONFIRMATION_DATA,
}
_NO_ENROLLMENT_MESSAGES = {
    "o discente selecionado nao possui matriculas em componentes do periodo de ferias vigente",
    "o discente selecionado nao possui solicitacoes de matricula",
}
_PROCESSING_MESSAGE = "processamento das matriculas"


class Enrollments:
    """Matrícula regular; a de férias fica em `VacationEnrollments`."""

    def __init__(self, session: Session) -> None:
        self._session = session

    async def get_enrollment_receipt(self) -> EnrollmentReceipt:
        """Lê o comprovante de solicitação de matrícula regular do discente."""
        page = await open_enrollment_page(
            self._session, _ENROLLMENT_RECEIPT_MENU_ACTION
        )
        with capture_parse_error(page):
            return _parse_enrollment_receipt(page)

    async def get_enrollment_receipt_html(self, registration: str) -> str:
        """Comprovante de matrícula regular para visualizar e imprimir no navegador."""
        page = await open_enrollment_page(
            self._session, _ENROLLMENT_RECEIPT_MENU_ACTION
        )
        with capture_parse_error(page):
            _parse_enrollment_receipt(page)
            return printable_html(page, registration)


async def open_enrollment_page(session: Session, menu_action: str) -> HtmlSoup:
    response = await open_menu(session, menu_action)
    with capture_parse_error(response):
        page = parse_html(response)
        if error := read_error_message(page):
            if lookup_key(error).rstrip(".") in _NO_ENROLLMENT_MESSAGES:
                raise EnrollmentNotFound(error)
            if is_processing_error(error):
                raise EnrollmentProcessing(error)
            rejection = enrollment_rejection(error)
            if rejection.reason is Reason.VACATION_ALREADY_TAKEN:
                raise rejection
            raise EnrollmentUnavailable(error)
        return page


def read_error_message(page: BeautifulSoup) -> str:
    return " ".join(clean_text(item) for item in page.select("ul.erros li")).strip()


def is_processing_error(message: str) -> bool:
    return _PROCESSING_MESSAGE in lookup_key(message)


def enrollment_rejection(message: str) -> EnrollmentRejected:
    text = lookup_key(message)
    for fragment, reason in _REJECTIONS.items():
        if fragment in text:
            return EnrollmentRejected(reason, message)
    return EnrollmentRejected(Reason.UNKNOWN, message)


def _parse_enrollment_receipt(page: BeautifulSoup) -> EnrollmentReceipt:
    heading = next(
        (
            clean_text(h)
            for h in page.find_all("h3")
            if "comprovante de solicitacao de matricula" in lookup_key(clean_text(h))
        ),
        "",
    )
    number_match = _RECEIPT_NUMBER_RE.search(heading)
    if number_match is None:
        raise SigaaParseError("Número do comprovante de solicitação ausente na tela.")

    semester = next(
        (
            match[1]
            for h in page.find_all("h4")
            if (match := _SEMESTER_RE.search(clean_text(h))) is not None
        ),
        None,
    )
    if semester is None:
        raise SigaaParseError("Período letivo ausente no comprovante de solicitação.")

    table = page.find("table", class_="listagem")
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de turmas ausente no comprovante de solicitação.")

    rows = [
        row
        for row in table.find_all("tr")
        if row.find_parent("table") is table and row.find("td", recursive=False)
    ]
    classrooms = tuple(_parse_receipt_row(row) for row in rows)
    return EnrollmentReceipt(
        number=number_match[1],
        semester=semester,
        classrooms=classrooms,
    )


def _parse_receipt_row(row: Tag) -> EnrollmentReceiptClassroom:
    cells = row.find_all("td", recursive=False)
    if len(cells) < 4:
        raise SigaaParseError(
            "Linha de turma com colunas insuficientes no comprovante de solicitação."
        )

    component_text = clean_text(cells[0])
    parsed = _RECEIPT_COMPONENT_RE.match(component_text)
    if parsed is None:
        raise SigaaParseError(
            f"Componente inválido no comprovante de solicitação: `{component_text}`."
        )

    turma_match = _RECEIPT_TURMA_RE.match(clean_text(cells[1]))
    number = turma_match[1].strip() if turma_match else ""
    if not number:
        raise SigaaParseError("Número da turma ausente no comprovante de solicitação.")

    status = clean_text(cells[3])
    if not status:
        raise SigaaParseError(
            "Situação da turma ausente no comprovante de solicitação."
        )

    link = cells[3].find("a")
    onclick = str(link.get("onclick") or "") if isinstance(link, Tag) else ""
    id_match = _ID_TURMA_RE.search(onclick)

    tag = parsed.group("tag") or ""
    re_enrollment = "rematricula" in lookup_key(tag) or "rematricula=true" in onclick

    hours = parsed.group("hours")
    return EnrollmentReceiptClassroom(
        classroom_sigaa_id=int(id_match[1]) if id_match else None,
        subject_code=parsed.group("code"),
        subject_name=parsed.group("name"),
        hours=int(hours) if hours is not None else None,
        number=number,
        room=clean_text(cells[2]) or None,
        status=status,
        re_enrollment=re_enrollment,
    )
