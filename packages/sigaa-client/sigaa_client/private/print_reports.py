import re
from base64 import b64encode
from collections.abc import Iterator
from functools import cache
from pathlib import Path
from typing import Literal

from bs4 import BeautifulSoup, Comment, Doctype, Tag

from ..exceptions import DocumentUnavailable, SigaaParseError
from ..utils.parsing import clean_text, lookup_key
from .classrooms import GRADES_REPORT_TITLE, _parse_grades

Report = Literal["enrollment-certificate", "grades"]
_ASSETS = Path(__file__).with_name("print_assets")
_MAX_HTML_CHARS = 2_000_000
_LOGIN_SELECTOR = (
    'input[type="password"], input[name="user.login"], input[name="j_username"], '
    'form#fm1, form[action*="verTelaLogin" i], form[action*="/cas/login" i], '
    'form[action*="autenticacao.unb.br" i]'
)
_ERROR_SELECTOR = "ul.erros li, .mensagemErro, #painel-erros li"
_DROP_SELECTOR = (
    ".voltar, .naoImprimir, script, style, link, form, iframe, object, embed, "
    "noscript, svg, math, template, textarea, button, select"
)
_TAGS = frozenset(
    [
        "a",
        "div",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "caption",
        "span",
        "h3",
        "h4",
        "b",
        "strong",
        "br",
        "p",
        "img",
    ]
)
_ATTRS = frozenset(
    [
        "id",
        "class",
        "align",
        "valign",
        "height",
        "width",
        "colspan",
        "rowspan",
        "cellspacing",
    ]
)
_STYLES = frozenset(
    {
        "font-size: 0.1em;",
        "background-color: #333366; color: white; font-weight: bold",
        "font-variant: small-caps;",
        "border-right: 1px solid #888;",
        "border-right: 1px solid #888; text-align: right",
        "clear: both;",
    }
)
_DATE_RE = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")
_REGISTRATION_RE = re.compile(r"matricula:\s*(\d+)\b")
_STUDENT_RE = re.compile(r"aluno\(a\):\s*.+?\s+-\s+(\d+)\b")
_JS_COMMENT_RE = re.compile(r"//[^\r\n]*|/\*.*?\*/", re.DOTALL)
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
_CODES_RE = re.compile(r"[A-Za-z0-9][\w.-]*(?:\s+[A-Za-z0-9][\w.-]*)*")
_TIME_RE = re.compile(r"\b([1-7]+)([MTN])(\d+)\b")
_START_TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})\b")
_SLOT_LOOKUP_RE = re.compile(r"""getElementById\(\s*(['"])[1-7]_\d+\1""")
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
_SLOT_RE = re.compile(r"^[1-7]_\d+$")
_AUTH_CODE_RE = re.compile(r"codigo de verificacao\s*:?\s*([a-z0-9]{6,})\b")
_CSP = (
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; "
    "base-uri 'none'; form-action 'none'"
)


@cache
def _asset_data_uri(name: str) -> str:
    mime = "image/jpeg" if name.endswith(".jpg") else "image/gif"
    encoded = b64encode((_ASSETS / name).read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


@cache
def _load_styles(grades: bool) -> str:
    names = ("base.css", "notas.css" if grades else "atestado.css")
    return "".join((_ASSETS / name).read_text(encoding="utf8") for name in names)


def _require(root: Tag, selector: str) -> Tag:
    matches = root.select(selector)
    if len(matches) != 1:
        raise SigaaParseError(
            f"Elemento único ausente ou duplicado no relatório do SIGAA: {selector}."
        )
    return matches[0]


def _enrolled_codes(courses: Tag) -> tuple[set[str], set[tuple[str, str, str]]]:
    all_codes: set[str] = set()
    scheduled: set[tuple[str, str, str]] = set()
    for row in courses.select("tr:has(td)"):
        cells = row.find_all("td", recursive=False)
        if any(cell.has_attr("colspan") for cell in cells):
            continue
        if len(cells) < 5 or not clean_text(cells[1]):
            raise SigaaParseError("Linha incompleta na tabela de matrículas.")
        code = clean_text(_require(row, "td.codigo"))
        status = lookup_key(clean_text(_require(row, "td.status")))
        schedule = clean_text(_require(row, "td.horario"))
        if not code or not status or not clean_text(_require(row, "td.turma")):
            raise SigaaParseError("Código, situação ou turma ausente no atestado.")
        all_codes.add(code)
        if not status.startswith("matriculad"):
            continue
        for days, shift, periods in _TIME_RE.findall(schedule):
            for period in periods:
                period_key = f"{shift}{period}"
                if period_key not in _VALID_PERIODS:
                    raise SigaaParseError("Período inválido no atestado.")
                scheduled.update((code, day, period_key) for day in days)
    return all_codes, scheduled


def _period_ids(grid: Tag) -> dict[str, str]:
    mapping: dict[str, str] = {}
    used_ids: set[str] = set()
    for row in grid.select("tr"):
        cells = row.find_all(["th", "td"], recursive=False)
        if not cells:
            continue
        start_match = _START_TIME_RE.match(clean_text(cells[0]))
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
    current = [token for token in clean_text(cell).split() if token != "---"]
    merged = list(dict.fromkeys([*current, *incoming.split()]))
    cell.clear()
    for index, code in enumerate(merged):
        if index:
            cell.append(soup.new_tag("br"))
        cell.append(code)


def _read_assignments(source: str) -> Iterator[tuple[str, str]]:
    source = _JS_COMMENT_RE.sub(" ", source).strip()
    if not _SLOT_LOOKUP_RE.search(source):
        return
    while source:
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
    courses = _require(report, "#matriculas")
    all_codes, expected = _enrolled_codes(courses)
    grids = report.select("#horario")
    if len(grids) > 1:
        raise SigaaParseError(
            "Elemento único duplicado no relatório do SIGAA: #horario."
        )
    grid = grids[0] if grids else None
    if grid is None:
        if expected:
            raise SigaaParseError("Grade horária ausente no atestado.")
    else:
        # O SIGAA envia os horários como atribuições JS. Ler apenas os códigos literais.
        for source in scripts:
            for slot, codes in _read_assignments(source):
                cell = _require(grid, f'td[id="{slot}"], span[id="{slot}"]')
                _merge_cell(soup, cell, codes)
        filled = {
            (token, str(cell["id"]))
            for cell in grid.find_all(["td", "span"], id=_SLOT_RE)
            for token in clean_text(cell).split()
            if token != "---"
        }
        period_ids = _period_ids(grid)
        expected_slots: set[tuple[str, str]] = set()
        for code, day, period_key in expected:
            horario_id = period_ids.get(period_key)
            if horario_id is None:
                raise SigaaParseError(
                    f"Horário {period_key} ausente na grade do atestado."
                )
            expected_slots.add((code, f"{day}_{horario_id}"))
        if not expected_slots.issubset(filled):
            raise SigaaParseError("Grade horária incompleta no atestado.")
        if any(code not in all_codes for code, _ in filled):
            raise SigaaParseError("Disciplina da grade ausente nas matrículas.")


def _sanitize(root: Tag) -> None:
    for node in root.select(_DROP_SELECTOR):
        node.decompose()
    for comment in root.find_all(string=lambda value: isinstance(value, Comment)):
        comment.extract()
    for tag in [root, *root.find_all(True)]:
        if tag.name not in _TAGS:
            tag.unwrap()
            continue
        for key in list(tag.attrs):
            if key not in _ATTRS and not (key == "style" and tag.get(key) in _STYLES):
                del tag[key]
        if tag.name == "a":
            tag["href"] = "#"
            tag["tabindex"] = "-1"
            tag["aria-disabled"] = "true"
    for image in root.select("img"):
        if image.find_parent(id="ufrn"):
            name, alt = "ufrn.gif", "UnB"
        elif image.find_parent(id="sinfo"):
            name, alt = "sinfo.gif", "UnB Tecnologia"
        elif image.find_parent(id="identificacao"):
            name, alt = "celular.jpg", "Disponível também no celular"
        else:
            image.decompose()
            continue
        image["src"] = _asset_data_uri(name)
        image["alt"] = alt


def printable_html(html: str, report: Report, registration: str) -> str:
    if len(html) > _MAX_HTML_CHARS:
        raise SigaaParseError("Relatório do SIGAA excede o tamanho permitido.")
    soup = BeautifulSoup(html, "lxml")
    has_container = (
        soup.select_one("#relatorio-container, #relatorio-paisagem-container")
        is not None
    )
    if soup.select_one(_LOGIN_SELECTOR) or (
        not has_container and "sessao expirada" in lookup_key(clean_text(soup))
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
    grades = report == "grades"
    root = _require(
        soup, "#relatorio-paisagem-container" if grades else "#relatorio-container"
    )
    ignored = {
        id(node) for node in root.select(_DROP_SELECTOR) if node.name != "script"
    }
    scripts = (
        []
        if grades
        else [
            script.get_text()
            for script in root.select("#relatorio script")
            if not any(id(parent) in ignored for parent in script.parents)
        ]
    )
    _sanitize(root)
    report_body = _require(root, "#relatorio")
    title = GRADES_REPORT_TITLE if grades else "Atestado de Matrícula"
    if lookup_key(clean_text(_require(report_body, "h3"))) != lookup_key(title):
        raise SigaaParseError("Relatório inesperado do SIGAA.")
    identity = _STUDENT_RE if grades else _REGISTRATION_RE
    info = lookup_key(clean_text(_require(report_body, "#identificacao")))
    if identity.findall(info) != [registration]:
        raise SigaaParseError("Matrícula ausente ou divergente no relatório.")
    header = _require(root, "#relatorio-cabecalho")
    footer = _require(root, "#relatorio-rodape")
    _require(header, "#ufrn img")
    _require(header, "#sinfo img")
    if grades:
        if not _parse_grades(report_body) or any(
            not table.select_one("tbody tr")
            for table in report_body.select("table.tabelaRelatorio")
        ):
            raise SigaaParseError("Relatório de notas sem disciplinas.")
    else:
        verification = lookup_key(clean_text(_require(report_body, "#autenticacao")))
        if not _AUTH_CODE_RE.search(verification):
            raise SigaaParseError("Código de verificação ausente no atestado.")
        _fill_schedule(soup, report_body, scripts)
    if not _DATE_RE.search(clean_text(header)) or not clean_text(footer):
        raise SigaaParseError("Data de emissão ou rodapé ausente no relatório.")
    # lxml pode inventar um doctype; preserva apenas o declarado pelo SIGAA (inclui Quirks Mode).
    doctype = next((node for node in soup.contents if isinstance(node, Doctype)), None)
    prefix = doctype.output_ready() if doctype else ""
    styles = _load_styles(grades)
    return (
        f'{prefix}<html lang="pt-BR"><head><meta charset="utf-8">'
        f'<meta http-equiv="Content-Security-Policy" content="{_CSP}">'
        f"<title>{title}</title><style>{styles}</style></head><body>{root}</body></html>"
    )
