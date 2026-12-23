import re
from collections.abc import AsyncIterator, Iterator
from urllib.parse import urlsplit

from bs4 import BeautifulSoup, Tag

from ..config import (
    DASHBOARD_PATH,
    SIGAA_BASE_URL,
    SIGAA_COOKIE_DOMAIN,
    SUMMER_ENROLLMENT_TERM_PATH,
)
from ..exceptions import (
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    EnrollmentUnavailable,
    SessionRenewed,
    SigaaParseError,
)
from ..exceptions import EnrollmentRejectionReason as Reason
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

_SIGAA_ORIGIN = urlsplit(SIGAA_BASE_URL)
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

_TERM_CLASSROOM_RE = re.compile(
    r"\bdisciplina\s+([A-Z0-9]+)\s*,.+?\bTurma\s+([^\s,]+)\s*,[^,]*?\b(\d{4}\.\d)\b",
    re.IGNORECASE,
)
_REQUESTED_MESSAGE = "Operação realizada com sucesso!"
_REMOVED_MESSAGE = "Solicitação de Matrícula removido(a) com sucesso."
_ENROLL_ICON_ALT = "Solicitar Matrícula"
_REMOVE_ICON_ALT = "Remover Matrícula"
_CONFIRM_FORM = "confirmacaoMatriculaFerias"
_CONFIRM_BUTTON = "Confirmar Matrícula"
_CONFIRMATION_OPTION = "confirmacaoMatriculaFerias:inputHiddenOpcaoExibir"
_PASSWORD_ONLY = "2"
_PASSWORD_FIELD = "confirmacaoMatriculaFerias:senha"
_REJECTIONS = {
    "reservada para matrizes curriculares": Reason.RESERVED_CLASSROOM,
    "ja solicitou matricula nesta turma": Reason.ALREADY_REQUESTED,
    "choque de horarios": Reason.SCHEDULE_CONFLICT,
    "nao possui os pre-requisitos": Reason.MISSING_PREREQUISITE,
    "necessario aceitar os termos": Reason.TERMS_NOT_ACCEPTED,
    "dados incorretos": Reason.INVALID_CONFIRMATION_DATA,
}


class Enrollments:
    def __init__(self, session: Session) -> None:
        self._session = session

    async def list_summer_classrooms(self) -> SummerEnrollmentOffer:
        """Lista as turmas abertas na tela de matrícula em turma de férias."""
        page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            semester, rows = _summer_listing(page)
            return SummerEnrollmentOffer(
                semester=semester, classrooms=tuple(c for _, c in rows)
            )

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

    async def change_summer_enrollment(
        self,
        removed: list[tuple[str, str, str]],
        classrooms: list[tuple[str, str, str]],
        password: str,
        *,
        accept_terms: bool,
    ) -> AsyncIterator[int]:
        """Valida o lote e informa quantas operações o SIGAA confirmou, na ordem enviada."""
        if classrooms and accept_terms is not True:
            raise EnrollmentRejected(Reason.TERMS_NOT_ACCEPTED)
        page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            semester, rows = _summer_listing(page)
            removed_keys = [(c, n.lstrip("0") or "0", s) for c, n, s in removed]
            classroom_keys = [(c, n.lstrip("0") or "0", s) for c, n, s in classrooms]
            index = {}
            for row, classroom in rows:
                key = (
                    classroom.subject_code,
                    classroom.number.lstrip("0") or "0",
                    classroom.semester,
                )
                if key in index and (key in removed_keys or key in classroom_keys):
                    raise SigaaParseError("Identificação ambígua na oferta de férias.")
                index[key] = (row, classroom)
            actions = []
            for i, key in enumerate([*removed_keys, *classroom_keys]):
                if key not in index or key[2] != semester:
                    raise EnrollmentClassroomNotFound(
                        "Turma ausente na oferta de férias."
                    )
                row, classroom = index[key]
                icon = _REMOVE_ICON_ALT if i < len(removed_keys) else _ENROLL_ICON_ALT
                _action_params(row, classroom, icon)
                actions.append((classroom.sigaa_id, icon))

        for i, (sigaa_id, icon) in enumerate(actions):
            # O ViewState da oferta só vale para o primeiro envio.
            await self._change_classroom(
                sigaa_id, icon, password, page if i == 0 else None
            )
            yield i + 1

    async def request_summer_enrollment(
        self,
        classroom_sigaa_id: int,
        password: str,
        *,
        accept_terms: bool,
    ) -> str:
        """Solicita matrícula em uma turma de férias e confirma o termo com a senha."""
        if accept_terms is not True:
            raise EnrollmentRejected(Reason.TERMS_NOT_ACCEPTED)
        return await self._change_classroom(
            classroom_sigaa_id, _ENROLL_ICON_ALT, password
        )

    async def remove_summer_enrollment(self, classroom_sigaa_id: int) -> str:
        """Remove uma solicitação de matrícula em turma de férias."""
        return await self._change_classroom(classroom_sigaa_id, _REMOVE_ICON_ALT, "")

    async def _change_classroom(
        self,
        classroom_sigaa_id: int,
        icon_alt: str,
        password: str,
        page: BeautifulSoup | None = None,
    ) -> str:
        if page is None:
            page = await self._open_menu(_SUMMER_ENROLLMENT_MENU_ACTION)
        with capture_parse_error(page):
            table = _summer_table(page)
            form = table.find_parent("form")
            if not isinstance(form, Tag):
                raise SigaaParseError("Formulário de turmas de férias ausente na tela.")
            row, classroom = _find_summer_classroom(table, classroom_sigaa_id)
            params = _action_params(row, classroom, icon_alt)
            action, payload = build_postback(form, params, read_viewstate(form))
        term = await self._post_action(action, payload)
        if icon_alt == _REMOVE_ICON_ALT:
            return _confirmation(term, _REMOVED_MESSAGE, "remoção")

        with capture_parse_error(term, include_html=False):
            form = read_form(term, _CONFIRM_FORM)
            read_viewstate(form)
            _check_term_classroom(form, classroom)
            values = _build_confirmation_values(form, password)
            action, payload = build_submit(form, values, _CONFIRM_BUTTON)
            if not _is_term_action(action):
                raise SigaaParseError(
                    "Destino inesperado na confirmação de matrícula de férias."
                )

        result = await self._post_action(action, payload)
        return _confirmation(result, _REQUESTED_MESSAGE, "solicitação")

    async def _post_action(self, action: str, payload: dict[str, str]) -> BeautifulSoup:
        # Session.stream impede que um redirecionamento repita o POST.
        async with self._session.stream(
            "POST",
            action,
            data=payload,
            allowed_hosts=(SIGAA_COOKIE_DOMAIN,),
            allow_renewal=False,
        ) as response:
            await response.aread()
            page = parse_html(response)
        if error := _read_error_message(page):
            raise _rejection(error)
        return page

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
            if error := _read_error_message(result):
                raise EnrollmentUnavailable(error)
            return result


def _read_error_message(page: BeautifulSoup) -> str:
    return " ".join(clean_text(item) for item in page.select("ul.erros li")).strip()


def _rejection(message: str) -> EnrollmentRejected:
    text = lookup_key(message)
    for fragment, reason in _REJECTIONS.items():
        if fragment in text:
            return EnrollmentRejected(reason, message)
    return EnrollmentRejected(Reason.UNKNOWN, message)


def _confirmation(page: BeautifulSoup, expected: str, operation: str) -> str:
    with capture_parse_error(page, include_html=False):
        for item in page.select("ul.info li"):
            if clean_text(item) == expected:
                return expected
        raise SigaaParseError(
            f"O SIGAA não confirmou a {operation} de matrícula de férias."
        )


def _summer_table(page: BeautifulSoup) -> Tag:
    table = page.find("table", id=_SUMMER_TABLE_ID)
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de turmas de férias ausente na tela.")
    return table


def _summer_rows(table: Tag) -> Iterator[tuple[Tag, str]]:
    unit = ""
    for row in table.select("tbody > tr"):
        classes = row.get("class") or []
        if "periodo" in classes:
            unit = clean_text(row)
        elif "disciplina" in classes:
            if not unit:
                raise SigaaParseError("Turma de férias sem unidade acadêmica anterior.")
            yield row, unit


def _find_summer_classroom(
    table: Tag, classroom_sigaa_id: int
) -> tuple[Tag, SummerEnrollmentClassroom]:
    for row, unit in _summer_rows(table):
        match = _PAINEL_TURMA_RE.search(str(row))
        if match and int(match[1]) == classroom_sigaa_id:
            return row, _parse_summer_row(row, unit)
    raise EnrollmentClassroomNotFound(
        f"Turma de férias {classroom_sigaa_id} não encontrada na listagem."
    )


def _action_params(
    row: Tag, classroom: SummerEnrollmentClassroom, icon_alt: str
) -> dict[str, str]:
    if icon_alt == _ENROLL_ICON_ALT and not classroom.can_enroll:
        if classroom.requested:
            raise EnrollmentRejected(Reason.ALREADY_REQUESTED)
        if classroom.restriction:
            raise _rejection(classroom.restriction)
        raise EnrollmentRejected(Reason.UNKNOWN)
    if icon_alt == _REMOVE_ICON_ALT and not classroom.can_remove:
        raise EnrollmentRejected(Reason.REMOVAL_UNAVAILABLE)

    img = row.find("img", alt=icon_alt)
    link = img.find_parent("a") if img else None
    params = link_params(link) if isinstance(link, Tag) else {}
    if params.get("id") != str(classroom.sigaa_id):
        raise SigaaParseError(
            f"Ação de {icon_alt} sem o ID da turma de férias selecionada."
        )
    return params


def _is_term_action(action: str) -> bool:
    url = urlsplit(action)
    path, sep, session_id = url.path.partition(";jsessionid=")
    return (
        url.scheme == _SIGAA_ORIGIN.scheme
        and url.netloc == _SIGAA_ORIGIN.netloc
        and not url.query
        and not url.fragment
        and path == SUMMER_ENROLLMENT_TERM_PATH
        and (
            not sep
            or (bool(session_id) and "/" not in session_id and ";" not in session_id)
        )
    )


def _check_term_classroom(form: Tag, classroom: SummerEnrollmentClassroom) -> None:
    match = _TERM_CLASSROOM_RE.search(clean_text(form))
    if not match or match.groups() != (
        classroom.subject_code,
        classroom.number,
        classroom.semester,
    ):
        raise SigaaParseError(
            "O termo de matrícula de férias não identifica a turma selecionada."
        )


def _build_confirmation_values(form: Tag, password: str) -> dict[str, str]:
    option = form.find("input", attrs={"name": _CONFIRMATION_OPTION})
    if not option or not option.get("value"):
        raise SigaaParseError(
            "Opção de confirmação ausente no termo de matrícula de férias."
        )
    fields = form.select(
        "input:not([type=hidden], [type=radio], [type=submit], [type=button]), select, textarea"
    )
    if option["value"] != _PASSWORD_ONLY or len(fields) > 1:
        raise EnrollmentRejected(Reason.ADDITIONAL_CONFIRMATION_REQUIRED)

    radios = form.select("input[type=radio]")
    if (
        "aceita os termos descritos acima" not in lookup_key(clean_text(form))
        or len(radios) != 2
        or {radio.get("value") for radio in radios} != {"true", "false"}
        or not radios[0].get("name")
        or radios[0].get("name") != radios[1].get("name")
        or any(radio.has_attr("disabled") for radio in radios)
    ):
        raise SigaaParseError(
            "Aceite ausente ou ambíguo no termo de matrícula de férias."
        )

    if (
        not fields
        or fields[0].get("type") != "password"
        or fields[0].get("name") != _PASSWORD_FIELD
    ):
        raise SigaaParseError(
            "Campo de senha ausente na confirmação de matrícula de férias."
        )

    return {str(radios[0]["name"]): "true", _PASSWORD_FIELD: password}


def _summer_listing(
    page: BeautifulSoup,
) -> tuple[str, list[tuple[Tag, SummerEnrollmentClassroom]]]:
    table = _summer_table(page)
    caption = table.find("caption")
    caption_text = clean_text(caption) if isinstance(caption, Tag) else ""
    semester_match = _SUMMER_CAPTION_RE.search(caption_text)
    if semester_match is None:
        raise SigaaParseError(
            "Período letivo ausente no cabeçalho das turmas de férias."
        )
    return semester_match[1], [
        (row, _parse_summer_row(row, unit)) for row, unit in _summer_rows(table)
    ]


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
    can_remove = row.find("img", alt=_REMOVE_ICON_ALT) is not None
    requested = can_remove or "matricula solicitada" in lookup_key(extra)
    restriction = clean_text(cells[6]) or None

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
        can_enroll=not requested
        and not restriction
        and row.find("img", alt=_ENROLL_ICON_ALT) is not None,
        can_remove=can_remove,
        restriction=restriction,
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
