import re
from collections.abc import Iterator

from bs4 import BeautifulSoup, Tag

from ..exceptions import DocumentUnavailable, SigaaParseError
from ..utils.parsing import clean_text, lookup_key
from .classrooms import GRADES_REPORT_TITLE, _parse_grades
from .report_html import (
    IGNORED_SELECTOR,
    JS_COMMENT_RE,
    ResourceRef,
    inline_resources,
    sanitize_report,
)
from .session import Session

_MAX_HTML_CHARS = 2_000_000
_LOGIN_SELECTOR = (
    'input[type="password"], input[name="user.login"], input[name="j_username"], '
    'form#fm1, form[action*="verTelaLogin" i], form[action*="/cas/login" i], '
    'form[action*="autenticacao.unb.br" i]'
)
_ERROR_SELECTOR = "ul.erros li, .mensagemErro, #painel-erros li"

_DATE_RE = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")
_STUDENT_RE = re.compile(r"aluno\(a\):\s*.+?\s+-\s+(\d+)\b")
_REGISTRATION_RE = re.compile(r"matricula:\s*(\d+)\b")
_VERIFICATION_RE = re.compile(r"codigo de verificacao\s*:?\s*([a-z0-9]{6,})\b")
_TOTAL_RE = re.compile(r"turmas matriculadas:\s*(\d+)\b")
_SLOT_RE = re.compile(r"^[1-7]_\d+$")
_TIME_RE = re.compile(r"\b([1-7]+)([MTN])(\d+)\b")
_START_TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})\b")
_SLOT_LOOKUP_RE = re.compile(r"""getElementById\(\s*(?P<q>['"])[1-7]_\d+(?P=q)""")
_PRINT_CALL_RE = re.compile(r"(?:window\s*\.\s*)?print\s*\(\s*\)\s*(?:;|$)")
_CODES_RE = re.compile(r"[A-Za-z0-9][\w.-]*(?:\s+[A-Za-z0-9][\w.-]*)*")
_VAR_ASSIGNMENT_RE = re.compile(
    r"""
    (?:(?:var|let|const)\s+)?elem\s*=\s*document\.getElementById\(\s*
    (?P<cq>['"])(?P<cell>[1-7]_\d+)(?P=cq)\s*\)\s*;\s*
    if\s*\(\s*elem\s*\)\s*(?P<brace>\{)?\s*
    elem\.innerHTML\s*
    (?:
        (?P<op>\+?=)\s*(?P<vq>['"])(?P<value>[^'"\\\r\n]*)(?P=vq)
        |=\s*\(?\s*elem\.innerHTML\s*===?\s*(?P<dq>['"])---(?P=dq)\s*\)?\s*\?\s*
        (?P<tvq>['"])(?P<tvalue>[^'"\\\r\n]*)(?P=tvq)\s*:\s*
        elem\.innerHTML\s*\+\s*
        (?:
            (?P<sq>['"])(?:,\s*|\s+|(?i:<br\s*/?>))(?P=sq)\s*\+\s*
            (?P<tvq2>['"])(?P=tvalue)(?P=tvq2)
            |(?P<cq2>['"])(?:,\s*|\s+|(?i:<br\s*/?>))(?P=tvalue)(?P=cq2)
        )
    )
    \s*;?(?(brace)\s*\})
    """,
    re.VERBOSE,
)
_DIRECT_ASSIGNMENT_RE = re.compile(
    r"""
    document\.getElementById\(\s*
    (?P<cq>['"])(?P<cell>[1-7]_\d+)(?P=cq)\s*\)\.innerHTML\s*
    (?P<op>\+?=)\s*(?P<vq>['"])(?P<value>[^'"\\\r\n]*)(?P=vq)\s*;?
    """,
    re.VERBOSE,
)
# O sufixo de `id="dia_id"` é a PK de `ensino.horario`; mapear pelo início da linha.
_PERIOD_BY_START = {
    "08:00": "M1",
    "08:55": "M2",
    "10:00": "M3",
    "10:55": "M4",
    "12:00": "M5",
    "12:55": "T1",
    "14:00": "T2",
    "14:55": "T3",
    "16:00": "T4",
    "16:55": "T5",
    "18:00": "T6",
    "19:00": "N1",
    "19:50": "N2",
    "20:50": "N3",
    "21:40": "N4",
}
_VALID_PERIODS = frozenset(_PERIOD_BY_START.values())


def _required(root: Tag, selector: str) -> Tag:
    matches = root.select(selector)
    if len(matches) != 1:
        raise SigaaParseError(
            f"Elemento único {selector} ausente ou duplicado no relatório."
        )
    return matches[0]


def _node_text(node: Tag) -> str:
    return " ".join(
        token
        for chunk in node.strings
        if chunk.parent is None or chunk.parent.name != "style"
        for token in str(chunk).split()
    )


def _parse_and_sanitize(
    html: str,
    registration: str,
    identity: re.Pattern[str],
    title: str,
    *,
    extract_scripts: bool = False,
) -> tuple[BeautifulSoup, Tag, list[tuple[Tag, ResourceRef]], list[str]]:
    if len(html) > _MAX_HTML_CHARS:
        raise SigaaParseError("Relatório do SIGAA excede o tamanho permitido.")
    soup = BeautifulSoup(html, "lxml")
    has_report = soup.select_one("#relatorio") is not None
    if soup.select_one(_LOGIN_SELECTOR) or (
        not has_report and "sessao expirada" in lookup_key(clean_text(soup))
    ):
        raise SigaaParseError(
            "Tela de login ou sessão expirada recebida em lugar do relatório."
        )
    if messages := list(
        dict.fromkeys(
            text for item in soup.select(_ERROR_SELECTOR) if (text := clean_text(item))
        )
    ):
        raise DocumentUnavailable(" ".join(messages))
    scripts: list[str] = []
    if extract_scripts:
        ignored = {id(node) for node in soup.select(IGNORED_SELECTOR)}
        scripts = [
            script.get_text()
            for script in soup.select("#relatorio script")
            if id(script) not in ignored
            and not any(id(parent) in ignored for parent in script.parents)
        ]
    # Sanitiza antes de validar para impedir que blocos removidos satisfaçam checagens.
    resources = sanitize_report(soup)
    report = _required(soup, "#relatorio")
    if lookup_key(_node_text(_required(report, "h3"))) != lookup_key(title):
        raise SigaaParseError("Relatório inesperado do SIGAA.")
    info = _required(report, "#identificacao")
    if identity.findall(lookup_key(_node_text(info))) != [registration]:
        raise SigaaParseError(
            "Matrícula ausente ou divergente na identificação do relatório."
        )
    header = _required(soup, "#relatorio-cabecalho")
    footer = _required(soup, "#relatorio-rodape")
    if not _DATE_RE.search(_node_text(header)) or not _node_text(footer):
        raise SigaaParseError("Data de emissão ou rodapé ausente no relatório.")
    _required(header, "#ufrn img")
    _required(header, "#sinfo img")
    return soup, report, resources, scripts


def _enrolled_codes(
    courses: Tag,
) -> tuple[int, set[str], set[tuple[str, str, str]], set[tuple[str, str, str]]]:
    count = 0
    all_codes: set[str] = set()
    expected: set[tuple[str, str, str]] = set()
    allowed: set[tuple[str, str, str]] = set()
    for row in courses.select("tr:has(td)"):
        cells = row.find_all("td", recursive=False)
        if any(cell.has_attr("colspan") for cell in cells):
            continue
        if len(cells) < 5 or not _node_text(cells[1]):
            raise SigaaParseError("Linha incompleta na tabela de matrículas.")
        code = _node_text(_required(row, "td.codigo"))
        status = lookup_key(_node_text(_required(row, "td.status")))
        schedule = _node_text(_required(row, "td.horario"))
        if not code or not status or not _node_text(_required(row, "td.turma")):
            raise SigaaParseError("Código, situação ou turma ausente no atestado.")
        count += 1
        all_codes.add(code)
        enrolled = status.startswith("matriculad")
        for days, shift, periods in _TIME_RE.findall(schedule):
            for period in periods:
                period_key = f"{shift}{period}"
                if period_key not in _VALID_PERIODS:
                    raise SigaaParseError("Período inválido no atestado.")
                slots = {(code, day, period_key) for day in days}
                allowed.update(slots)
                if enrolled:
                    expected.update(slots)
    return count, all_codes, expected, allowed


def _period_ids(grid: Tag) -> dict[str, str]:
    mapping: dict[str, str] = {}
    used_ids: set[str] = set()
    for row in grid.select("tr"):
        cells = row.find_all(["th", "td"], recursive=False)
        if not cells:
            continue
        start_match = _START_TIME_RE.match(_node_text(cells[0]))
        if not start_match:
            continue
        start = f"{int(start_match[1]):02d}:{start_match[2]}"
        period_key = _PERIOD_BY_START.get(start)
        if not period_key:
            continue
        row_ids = {
            str(cell["id"]).partition("_")[2]
            for cell in row.find_all(["td", "span"], id=_SLOT_RE)
        }
        if not row_ids:
            continue
        if len(row_ids) != 1:
            raise SigaaParseError("Linha de horário inconsistente no atestado.")
        horario_id = next(iter(row_ids))
        if period_key in mapping or horario_id in used_ids:
            raise SigaaParseError("Horário duplicado na grade do atestado.")
        mapping[period_key] = horario_id
        used_ids.add(horario_id)
    return mapping


def _merge_cell(soup: BeautifulSoup, cell: Tag, incoming: str) -> None:
    current = [token for token in _node_text(cell).split() if token != "---"]
    merged = list(dict.fromkeys([*current, *incoming.split()]))
    cell.clear()
    for index, code in enumerate(merged):
        if index:
            cell.append(soup.new_tag("br"))
        cell.append(code)


def _read_assignments(source: str) -> Iterator[tuple[str, str]]:
    source = JS_COMMENT_RE.sub(" ", source).strip()
    if not _SLOT_LOOKUP_RE.search(source):
        return
    while source:
        if call := _PRINT_CALL_RE.match(source):
            source = source[call.end() :].lstrip()
            continue
        match = _VAR_ASSIGNMENT_RE.match(source) or _DIRECT_ASSIGNMENT_RE.match(source)
        if not match:
            raise SigaaParseError("Formato de horários desconhecido no atestado.")
        raw = match["value"] if match["value"] is not None else match["tvalue"]
        codes = clean_text(BeautifulSoup(raw, "lxml"))
        if match["op"] == "+=":
            codes = codes.lstrip(" ,")
        if not _CODES_RE.fullmatch(codes):
            raise SigaaParseError("Horário inválido no atestado.")
        yield match["cell"], codes
        source = source[match.end() :].lstrip()


def _fill_schedule(soup: BeautifulSoup, report: Tag, scripts: list[str]) -> None:
    courses = _required(report, "#matriculas")
    row_count, all_codes, expected, allowed = _enrolled_codes(courses)
    total = _TOTAL_RE.search(lookup_key(_node_text(report)))
    if not total or int(total[1]) != row_count:
        raise SigaaParseError("Quantidade de turmas inconsistente no atestado.")
    grids = report.select("#horario")
    if len(grids) > 1:
        raise SigaaParseError(
            "Elemento único #horario ausente ou duplicado no relatório."
        )
    if not grids:
        if expected:
            raise SigaaParseError("Grade horária ausente no atestado.")
        return
    grid = grids[0]
    # Só interpreta as atribuições de texto do SIGAA, nunca executa o script.
    for source in scripts:
        for slot, codes in _read_assignments(source):
            cell = _required(grid, f'td[id="{slot}"], span[id="{slot}"]')
            _merge_cell(soup, cell, codes)
    filled = {
        (token, str(cell["id"]))
        for cell in grid.find_all(["td", "span"], id=_SLOT_RE)
        for token in _node_text(cell).split()
        if token != "---"
    }
    period_ids = _period_ids(grid)
    expected_slots: set[tuple[str, str]] = set()
    for code, day, period_key in expected:
        horario_id = period_ids.get(period_key)
        if horario_id is None:
            raise SigaaParseError(f"Horário {period_key} ausente na grade do atestado.")
        expected_slots.add((code, f"{day}_{horario_id}"))
    allowed_slots = {
        (code, f"{day}_{horario_id}")
        for code, day, period_key in allowed
        if (horario_id := period_ids.get(period_key)) is not None
    }
    if not expected_slots.issubset(filled):
        raise SigaaParseError("Grade horária incompleta no atestado.")
    if any(code not in all_codes for code, _ in filled):
        raise SigaaParseError("Disciplina da grade ausente nas matrículas.")
    if not filled.issubset(allowed_slots):
        raise SigaaParseError("Grade horária com horário divergente no atestado.")


async def prepare_grades(session: Session, html: str, registration: str) -> str:
    soup, report, resources, _ = _parse_and_sanitize(
        html, registration, _STUDENT_RE, GRADES_REPORT_TITLE
    )
    if not _parse_grades(report) or any(
        not table.select_one("tbody tr")
        for table in report.select("table.tabelaRelatorio")
    ):
        raise SigaaParseError("Relatório de notas sem disciplinas.")
    return await inline_resources(session, soup, resources)


async def prepare_enrollment(session: Session, html: str, registration: str) -> str:
    soup, report, resources, scripts = _parse_and_sanitize(
        html,
        registration,
        _REGISTRATION_RE,
        "Atestado de Matrícula",
        extract_scripts=True,
    )
    verification = lookup_key(_node_text(_required(report, "#autenticacao")))
    if not _VERIFICATION_RE.search(verification):
        raise SigaaParseError("Código de verificação ausente no atestado.")
    _fill_schedule(soup, report, scripts)
    return await inline_resources(session, soup, resources)
