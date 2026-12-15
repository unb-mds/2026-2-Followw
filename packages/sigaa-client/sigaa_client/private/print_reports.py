import re
from base64 import b64encode
from pathlib import Path
from typing import Literal

from bs4 import BeautifulSoup, Comment, Tag

from ..exceptions import DocumentUnavailable, SigaaParseError
from ..utils.parsing import clean_text
from .classrooms import GRADES_REPORT_TITLE

Report = Literal["enrollment-certificate", "grades"]
_ASSETS = Path(__file__).with_name("print_assets")
_TAGS = frozenset(
    [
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
_STYLES = {
    "font-size: 0.1em;",
    "background-color: #333366; color: white; font-weight: bold",
    "font-variant: small-caps;",
    "border-right: 1px solid #888;",
    "border-right: 1px solid #888; text-align: right",
    "clear: both;",
}
_ASSIGNMENT = re.compile(
    r"var\s+elem\s*=\s*document\.getElementById\(\s*"
    r"""(['"])(?P<cell>[1-7]_\d+)\1\s*\)\s*;\s*"""
    r"if\s*\(\s*elem\s*\)\s*elem\.innerHTML\s*=\s*"
    r"""(['"])(?P<value>[^'"\\\r\n]*)\3\s*;"""
)
_CODES = re.compile(r"[A-Z]+\d+(?:\s+[A-Z]+\d+)*")
_TIME = re.compile(r"\b[1-7]+[MTN]\d+\b")
_AUTH_CODE = re.compile(r"\b[a-fA-F0-9]{10}\b")


def _require(root: Tag, selector: str) -> Tag:
    node = root.select_one(selector)
    if node is None:
        raise SigaaParseError(f"Elemento ausente no relatório do SIGAA: {selector}.")
    return node


def _fill_schedule(report: Tag) -> None:
    grid = _require(report, "#horario")
    courses = _require(report, "#matriculas")
    # O SIGAA envia os horários como atribuições JS. Ler apenas os códigos literais.
    for script in report.find_all("script"):
        text = script.get_text()
        if _ASSIGNMENT.sub("", text).strip():
            raise SigaaParseError("Formato de horários desconhecido no atestado.")
        for match in _ASSIGNMENT.finditer(text):
            cell = grid.find(["td", "span"], id=match["cell"])
            codes = clean_text(BeautifulSoup(match["value"], "lxml"))
            if not isinstance(cell, Tag) or not _CODES.fullmatch(codes):
                raise SigaaParseError("Horário inválido no atestado.")
            cell.string = codes
    if _TIME.search(clean_text(courses)) and not any(
        _CODES.fullmatch(clean_text(td)) for td in grid.select("td")
    ):
        raise SigaaParseError("Grade de horários vazia no atestado.")
    if not _AUTH_CODE.search(clean_text(_require(report, "#autenticacao p"))):
        raise SigaaParseError("Código de verificação ausente no atestado.")


def _sanitize(root: Tag) -> None:
    for node in root.select(
        ".voltar, .naoImprimir, script, style, link, form, iframe, object, svg, template"
    ):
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
        mime = "image/jpeg" if name.endswith(".jpg") else "image/gif"
        image["src"] = (
            f"data:{mime};base64," + b64encode((_ASSETS / name).read_bytes()).decode()
        )
        image["alt"] = alt


def printable_html(html: str, report: Report, registration: str) -> str:
    soup = BeautifulSoup(html, "lxml")
    if message := soup.select_one("ul.erros li"):
        raise DocumentUnavailable(clean_text(message))
    grades = report == "grades"
    root = _require(
        soup, "#relatorio-paisagem-container" if grades else "#relatorio-container"
    )
    title = GRADES_REPORT_TITLE if grades else "Atestado de Matrícula"
    if clean_text(_require(root, "#relatorio h3")) != title:
        raise SigaaParseError("Relatório inesperado do SIGAA.")
    if registration not in re.findall(
        r"\d+", clean_text(_require(root, "#identificacao"))
    ):
        raise SigaaParseError("Matrícula divergente no relatório.")
    _require(root, "#relatorio-cabecalho")
    _require(root, "#relatorio-rodape")
    if grades:
        _require(root, "table.tabelaRelatorio tr td")
    else:
        _fill_schedule(_require(root, "#relatorio"))
    _sanitize(root)
    styles = "".join(
        (_ASSETS / name).read_text(encoding="utf8")
        for name in ("base.css", "notas.css" if grades else "atestado.css")
    )
    # O relatório de notas usa o modo de compatibilidade para dimensionar as tabelas.
    doctype = "" if grades else "<!doctype html>"
    return (
        f'{doctype}<html lang="pt-BR"><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
        "img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">"
        f"<title>{title}</title><style>{styles}</style></head><body>{root}</body></html>"
    )
