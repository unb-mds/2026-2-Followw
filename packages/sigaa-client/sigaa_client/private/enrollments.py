import re
from datetime import date

from bs4 import BeautifulSoup, Tag

from ..config import DASHBOARD_PATH
from ..exceptions import (
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    EnrollmentUnavailable,
    SessionRenewed,
    SigaaParseError,
)
from ..models import (
    EnrollmentReceipt,
    EnrollmentReceiptClassroom,
    SummerEnrollmentClassroom,
    SummerEnrollmentOffer,
    SummerEnrollmentReceipt,
    SummerEnrollmentReceiptClassroom,
)
from ..utils.jsf import (
    build_menu_action,
    build_postback,
    build_submit,
    link_params,
    read_form,
    read_viewstate,
)
from ..utils.parse_context import capture_parse_error, parse_html
from ..utils.parsing import clean_text, lookup_key
from .session import Session

_MENU_FORM = "menu:form_menu_discente"
_SUMMER_ENROLLMENT_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ confirmacaoMatriculaFeriasBean.iniciar}"
)
_ENROLLMENT_RECEIPT_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]"
    "#{ matriculaGraduacao.verComprovanteSolicitacoes}"
)
_SUMMER_RECEIPT_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]"
    "#{ portalDiscente.atestadoMatriculaUnbFerias}"
)

_SUMMER_TABLE_ID = "lista-turmas-curriculo"
_SUMMER_CAPTION_RE = re.compile(r"per[ií]odo\s+(\d{4}\.\d)", re.IGNORECASE)
_SUMMER_CLASSROOM_RE = re.compile(
    r"^(?P<code>[A-Z0-9]+)\s*-\s*(?P<name>.+?)\s*\((?P<hours>\d+)h\)\s*-\s*"
    r"Turma:\s*(?P<number>[^\s(]+)\s*\((?P<semester>\d{4}\.\d)\)"
    r"(?:\s*\((?P<extra>[^)]+)\))?$"
)
_PAINEL_TURMA_RE = re.compile(r"PainelTurma\.show\((\d+)\)")
_PAINEL_COMPONENTE_RE = re.compile(r"PainelComponente\.show\((\d+)")
_PROFESSOR_HOURS_RE = re.compile(r"\s*\(\d+h\)\s*")
_PROFESSOR_SPLIT_RE = re.compile(r"\s*(?:,|(?:\s+e\s+))\s*")

_RECEIPT_NUMBER_RE = re.compile(r"N[°º]\s*([0-9]+)")
_SEMESTER_RE = re.compile(r"\b(\d{4}\.\d)\b")
_RECEIPT_COMPONENT_RE = re.compile(
    r"^(?P<code>[A-Z0-9]+)\s*-\s*(?P<name>.+?)(?:\s*-\s*(?P<hours>\d+)h)?"
    r"(?:\s*\((?P<tag>[^)]+)\))?$"
)
_RECEIPT_TURMA_RE = re.compile(r"^(?:Turma\s+)?(.+)$", re.IGNORECASE)
_ID_TURMA_RE = re.compile(r"idTurma=(\d+)")
_VERIFICATION_CODE_RE = re.compile(
    r"c[oó]digo\s+de\s+verifica[cç][aã]o\s+([0-9A-Za-z]+)", re.IGNORECASE
)

_ENROLL_ICON_ALT = "Solicitar Matrícula"
_REMOVE_ICON_ALT = "Remover Matrícula"
_CONFIRM_FORM = "confirmacaoMatriculaFerias"
_CONFIRM_BUTTON = "Confirmar Matrícula"
_CPF_FIELD = "confirmacaoMatriculaFerias:cpf"
_BIRTH_DATE_FIELD = "confirmacaoMatriculaFerias:Data"
_PASSWORD_FIELD = "confirmacaoMatriculaFerias:senha"


class Enrollments:
    def __init__(self, session: Session) -> None:
        self._session = session

    async def list_summer_classrooms(self) -> SummerEnrollmentOffer:
        """Lista as turmas abertas na tela de matrícula em turma de férias."""
        page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            return _parse_summer_offer(page)

    async def get_enrollment_receipt(self) -> EnrollmentReceipt:
        """Lê o comprovante de solicitação de matrícula regular do discente."""
        page = await self._open_menu(_ENROLLMENT_RECEIPT_MENU_ACTION)
        with capture_parse_error(page):
            return _parse_enrollment_receipt(page)

    async def get_summer_enrollment_receipt(self) -> SummerEnrollmentReceipt:
        """Lê o comprovante/atestado de matrícula para turmas de férias."""
        page = await self._open_menu(_SUMMER_RECEIPT_MENU_ACTION)
        with capture_parse_error(page):
            return _parse_summer_receipt(page)

    async def request_summer_enrollment(
        self,
        classroom_sigaa_id: int,
        password: str,
        *,
        cpf: str | None = None,
        birth_date: date | None = None,
    ) -> str:
        """Solicita matrícula em uma turma de férias e confirma o termo com a senha."""
        page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            form, link = _find_summer_action(page, classroom_sigaa_id, _ENROLL_ICON_ALT)
            action, payload = build_postback(
                form, link_params(link), read_viewstate(form)
            )

        term_response = await self._session.post(
            action, data=payload, allow_renewal=False
        )
        with capture_parse_error(term_response):
            term_page = parse_html(term_response)
            _raise_if_rejected(term_page)
            confirm_form = read_form(term_page, _CONFIRM_FORM)
            values = _build_confirmation_values(
                confirm_form, password=password, cpf=cpf, birth_date=birth_date
            )
            confirm_action, confirm_payload = build_submit(
                confirm_form, values, _CONFIRM_BUTTON
            )

        confirm_response = await self._session.post(
            confirm_action, data=confirm_payload, allow_renewal=False
        )
        with capture_parse_error(confirm_response):
            result = parse_html(confirm_response)
            _raise_if_rejected(result)
            if message := _read_info_message(result):
                return message
            raise SigaaParseError(
                "O SIGAA não confirmou a solicitação de matrícula de férias."
            )

    async def remove_summer_enrollment(self, classroom_sigaa_id: int) -> str:
        """Remove uma solicitação de matrícula em turma de férias."""
        page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            form, link = _find_summer_action(page, classroom_sigaa_id, _REMOVE_ICON_ALT)
            action, payload = build_postback(
                form, link_params(link), read_viewstate(form)
            )

        response = await self._session.post(action, data=payload, allow_renewal=False)
        with capture_parse_error(response):
            result = parse_html(response)
            _raise_if_rejected(result)
            if message := _read_info_message(result):
                return message
            raise SigaaParseError(
                "O SIGAA não confirmou a remoção da solicitação de matrícula de férias."
            )

    async def _open_menu(self, menu_action: str) -> BeautifulSoup:
        try:
            return await self._post_menu(menu_action, allow_renewal=True)
        except SessionRenewed:
            return await self._post_menu(menu_action, allow_renewal=False)

    async def _post_menu(
        self, menu_action: str, *, allow_renewal: bool
    ) -> BeautifulSoup:
        dashboard = await self._session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
        with capture_parse_error(dashboard):
            page = parse_html(dashboard)
            form = read_form(page, _MENU_FORM)
            read_viewstate(form)
            action, payload = build_menu_action(form, menu_action)
        response = await self._session.post(
            action, data=payload, allow_renewal=allow_renewal
        )
        with capture_parse_error(response):
            result = parse_html(response)
            _raise_if_unavailable(result)
            return result


def _raise_if_unavailable(page: BeautifulSoup) -> None:
    if text := _read_error_message(page):
        raise EnrollmentUnavailable(text)


def _raise_if_rejected(page: BeautifulSoup) -> None:
    if text := _read_error_message(page):
        raise EnrollmentRejected(text)


def _read_error_message(page: BeautifulSoup) -> str | None:
    messages = [clean_text(item) for item in page.select("ul.erros li")]
    text = " ".join(msg for msg in messages if msg)
    return text or None


def _read_info_message(page: BeautifulSoup) -> str | None:
    messages = [clean_text(item) for item in page.select("ul.info li")]
    text = " ".join(msg for msg in messages if msg)
    return text or None


def _find_summer_action(
    page: BeautifulSoup, classroom_sigaa_id: int, icon_alt: str
) -> tuple[Tag, Tag]:
    table = page.find("table", id=_SUMMER_TABLE_ID)
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de turmas de férias ausente na tela.")
    form = table.find_parent("form")
    if not isinstance(form, Tag):
        raise SigaaParseError("Formulário de turmas de férias ausente na tela.")

    marker = f"PainelTurma.show({classroom_sigaa_id})"
    for row in table.select("tbody > tr.disciplina"):
        if marker not in str(row):
            continue
        img = row.find("img", alt=icon_alt)
        if (
            isinstance(img, Tag)
            and isinstance(img.parent, Tag)
            and img.parent.name == "a"
            and link_params(img.parent)
        ):
            return form, img.parent
        cells = row.find_all("td", recursive=False)
        restriction = clean_text(cells[6]) if len(cells) > 6 else ""
        if icon_alt == _ENROLL_ICON_ALT:
            raise EnrollmentRejected(
                restriction or "Matrícula não disponível para esta turma."
            )
        raise EnrollmentRejected(
            "Esta turma não possui solicitação de matrícula removível."
        )

    raise EnrollmentClassroomNotFound(
        f"Turma de férias {classroom_sigaa_id} não encontrada na listagem."
    )


def _build_confirmation_values(
    form: Tag,
    *,
    password: str,
    cpf: str | None,
    birth_date: date | None,
) -> dict[str, str]:
    accept_radio = form.find("input", attrs={"type": "radio", "value": "true"})
    if not isinstance(accept_radio, Tag) or not accept_radio.get("name"):
        raise SigaaParseError(
            "Opção de aceite do termo ausente na confirmação de matrícula de férias."
        )

    password_input = form.find("input", attrs={"name": _PASSWORD_FIELD}) or form.find(
        "input", attrs={"type": "password"}
    )
    if not isinstance(password_input, Tag) or not password_input.get("name"):
        raise SigaaParseError(
            "Campo de senha ausente na confirmação de matrícula de férias."
        )

    values: dict[str, str] = {
        str(accept_radio["name"]): "true",
        str(password_input["name"]): password,
    }

    if form.find("input", attrs={"name": _CPF_FIELD}) is not None:
        if not cpf:
            raise EnrollmentRejected(
                "O SIGAA solicitou CPF para confirmar a matrícula de férias."
            )
        values[_CPF_FIELD] = cpf

    if form.find("input", attrs={"name": _BIRTH_DATE_FIELD}) is not None:
        if birth_date is None:
            raise EnrollmentRejected(
                "O SIGAA solicitou data de nascimento para confirmar a matrícula de férias."
            )
        values[_BIRTH_DATE_FIELD] = birth_date.strftime("%d/%m/%Y")

    return values


def _parse_summer_offer(page: BeautifulSoup) -> SummerEnrollmentOffer:
    table = page.find("table", id=_SUMMER_TABLE_ID)
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de turmas de férias ausente na tela.")

    caption = table.find("caption")
    caption_text = clean_text(caption) if isinstance(caption, Tag) else ""
    semester_match = _SUMMER_CAPTION_RE.search(caption_text)
    if semester_match is None:
        raise SigaaParseError(
            "Período letivo ausente no cabeçalho das turmas de férias."
        )
    semester = semester_match[1]

    classrooms: list[SummerEnrollmentClassroom] = []
    current_unit = ""
    for row in table.select("tbody > tr"):
        classes = row.get("class") or []
        if "periodo" in classes:
            current_unit = clean_text(row)
            continue
        if "disciplina" not in classes:
            continue
        if not current_unit:
            raise SigaaParseError("Turma de férias sem unidade acadêmica anterior.")
        classrooms.append(_parse_summer_row(row, current_unit))

    return SummerEnrollmentOffer(semester=semester, classrooms=tuple(classrooms))


def _parse_summer_row(row: Tag, unit: str) -> SummerEnrollmentClassroom:
    cells = row.find_all("td", recursive=False)
    if len(cells) < 7:
        raise SigaaParseError("Linha de turma de férias com colunas insuficientes.")

    row_html = str(row)
    turma_match = _PAINEL_TURMA_RE.search(row_html)
    comp_match = _PAINEL_COMPONENTE_RE.search(row_html)
    if turma_match is None or comp_match is None:
        raise SigaaParseError("IDs de turma ou componente ausentes na turma de férias.")

    title_text = clean_text(cells[1])
    parsed = _SUMMER_CLASSROOM_RE.match(title_text)
    if parsed is None:
        raise SigaaParseError(
            f"Formato inesperado na identificação da turma de férias: `{title_text}`."
        )

    extra = parsed.group("extra") or ""
    can_enroll = row.find("img", alt=_ENROLL_ICON_ALT) is not None
    can_remove = row.find("img", alt=_REMOVE_ICON_ALT) is not None
    requested = can_remove or "matricula solicitada" in lookup_key(extra)

    professors = _parse_professors(clean_text(cells[2]))
    status = clean_text(cells[3])
    if not status:
        raise SigaaParseError("Situação ausente na turma de férias.")

    return SummerEnrollmentClassroom(
        sigaa_id=int(turma_match[1]),
        subject_sigaa_id=int(comp_match[1]),
        subject_code=parsed.group("code"),
        subject_name=parsed.group("name"),
        hours=int(parsed.group("hours")),
        number=parsed.group("number"),
        semester=parsed.group("semester"),
        unit=unit,
        professors=professors,
        status=status,
        schedule=clean_text(cells[4]) or None,
        room=clean_text(cells[5]) or None,
        requested=requested,
        can_enroll=can_enroll,
        can_remove=can_remove,
        restriction=clean_text(cells[6]) or None,
    )


def _parse_professors(text: str) -> tuple[str, ...]:
    if not text:
        return ()
    without_hours = _PROFESSOR_HOURS_RE.sub(" ", text).strip()
    parts = [part.strip() for part in _PROFESSOR_SPLIT_RE.split(without_hours)]
    return tuple(part for part in parts if part)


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

    classrooms = tuple(_parse_receipt_row(row) for row in table.select("tbody > tr"))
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


def _parse_summer_receipt(page: BeautifulSoup) -> SummerEnrollmentReceipt:
    ident = page.find("table", id="identificacao")
    if not isinstance(ident, Tag):
        raise SigaaParseError(
            "Tabela de identificação ausente no comprovante de férias."
        )

    semester: str | None = None
    for cell in ident.find_all(["th", "td"]):
        if "periodo letivo" in lookup_key(clean_text(cell)):
            sibling = cell.find_next_sibling("td")
            if isinstance(sibling, Tag):
                match = _SEMESTER_RE.search(clean_text(sibling))
                if match is not None:
                    semester = match[1]
                    break
    if semester is None:
        raise SigaaParseError("Período letivo ausente no comprovante de férias.")

    table = page.find("table", id="matriculas")
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de matrículas ausente no comprovante de férias.")

    classrooms: list[SummerEnrollmentReceiptClassroom] = []
    for row in table.find_all("tr"):
        cells = row.find_all("td", recursive=False)
        if not cells:
            continue
        if len(cells) < 5:
            raise SigaaParseError(
                "Linha de turma com colunas insuficientes no comprovante de férias."
            )
        classrooms.append(_parse_summer_receipt_row(cells))

    verif_match = _VERIFICATION_CODE_RE.search(clean_text(page))
    return SummerEnrollmentReceipt(
        semester=semester,
        verification_code=verif_match[1] if verif_match else None,
        classrooms=tuple(classrooms),
    )


def _parse_summer_receipt_row(cells: list[Tag]) -> SummerEnrollmentReceiptClassroom:
    code = clean_text(cells[0])
    if not code:
        raise SigaaParseError("Código da disciplina ausente no comprovante de férias.")

    details = cells[1]
    name_span = details.find("span", class_="componente")
    name = clean_text(name_span) if isinstance(name_span, Tag) else ""
    if not name:
        raise SigaaParseError("Nome da disciplina ausente no comprovante de férias.")

    professors = tuple(
        prof
        for span in details.find_all("span", class_="docente")
        if (prof := clean_text(span))
    )

    type_span = details.find("span", class_="tipoComponente")
    component_type = (
        re.sub(r"^Tipo:\s*", "", clean_text(type_span), flags=re.IGNORECASE).strip()
        or None
        if isinstance(type_span, Tag)
        else None
    )

    room_span = details.find("span", class_="local")
    room = (
        re.sub(r"^Local:\s*", "", clean_text(room_span), flags=re.IGNORECASE).strip()
        or None
        if isinstance(room_span, Tag)
        else None
    )

    number = clean_text(cells[2])
    status = clean_text(cells[3])
    if not number or not status:
        raise SigaaParseError(
            "Turma ou status ausente no comprovante de matrícula de férias."
        )

    return SummerEnrollmentReceiptClassroom(
        subject_code=code,
        subject_name=name,
        number=number,
        status=status,
        schedule=clean_text(cells[4]) or None,
        room=room,
        professors=professors,
        component_type=component_type,
    )
