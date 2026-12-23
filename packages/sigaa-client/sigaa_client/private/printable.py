"""Relatórios que o SIGAA só entrega em HTML, prontos para o navegador imprimir."""

import re
from base64 import b64encode
from functools import cache
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, Comment, Tag

from ..exceptions import SigaaParseError
from ..utils.parsing import clean_text

_ASSETS = Path(__file__).with_name("printable_assets")
_CONTAINER_SELECTOR = "#relatorio-container, #relatorio-paisagem-container"
_CERTIFICATE_SELECTOR = "#matriculas"
_DROP_SELECTOR = (
    ".voltar, .naoImprimir, script, noscript, template, iframe, object, embed, "
    "svg, math, link, meta, base, input, textarea, select, button, "
    "title, xmp, noembed, noframes, plaintext"
)
_UNSAFE_CSS_RE = re.compile(r"@import\b[^;]*;?|url\s*\([^)]*\)", re.IGNORECASE)
_TAG_RE = re.compile(
    r"div|span|p|br|hr|h[1-6]|b|strong|i|em|u|small|su[bp]|font|center|ul|ol|li"
    r"|table|caption|colgroup|col|thead|tbody|tfoot|t[rhd]|img|style"
)
_ATTR_RE = re.compile(
    r"id|class|style|v?align|width|height|colspan|rowspan|border"
    r"|cellpadding|cellspacing|bgcolor|color|size"
)
_IMAGES = {
    "/shared/img/instituicao/ufrn.gif": ("ufrn.gif", "UnB"),
    "/shared/img/instituicao/sinfo.gif": ("sinfo.gif", "STI"),
    "/sigaa/img/celular.jpg": ("celular.jpg", ""),
}
_MIME_TYPES = {".gif": "image/gif", ".jpg": "image/jpeg"}
_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'"

_JS_COMMENT_RE = re.compile(r"//[^\r\n]*|/\*.*?\*/", re.DOTALL)
_SLOT_SCRIPT_RE = re.compile(
    r"getElementById\(\s*['\"]([1-7]_\d+)['\"]\s*\)(.*?)(?=getElementById|\Z)",
    re.DOTALL,
)
_JS_STRING_RE = re.compile(r"'([^']*)'|\"([^\"]*)\"")
_EMPTY_SLOT = "---"


def printable_html(page: BeautifulSoup, registration: str) -> str:
    """Documento autocontido e sem scripts; altera `page`, então leia os dados antes."""
    containers = page.select(_CONTAINER_SELECTOR)
    if len(containers) != 1:
        raise SigaaParseError("Relatório ausente ou duplicado na tela do SIGAA.")
    report = containers[0]
    if not re.search(rf"\b{re.escape(registration)}\b", clean_text(report)):
        raise SigaaParseError("Relatório do SIGAA sem a matrícula do discente.")

    _fill_schedule(page, report)
    _sanitize(report)

    heading = report.find("h3")
    title = clean_text(heading) if isinstance(heading, Tag) else ""
    styles = _read_style("report.css")
    if report.select_one(_CERTIFICATE_SELECTOR):
        styles += _read_style("atestado_matricula.css")
    # Sem doctype, como no SIGAA: o modo padrão muda o tamanho das fontes nas tabelas.
    return (
        '<html lang="pt-BR"><head><meta charset="utf-8">'
        f'<meta http-equiv="Content-Security-Policy" content="{_CSP}">'
        f"<title>{escape(title or 'Documento do SIGAA')}</title>"
        f"<style>{styles}</style></head><body>{report}</body></html>"
    )


def _fill_schedule(page: BeautifulSoup, report: Tag) -> None:
    """Aplica as disciplinas que o SIGAA escreve na grade por JS, sem executar o script."""
    text = clean_text(report)
    slots: dict[str, list[str]] = {}
    for script in report.find_all("script"):
        source = _JS_COMMENT_RE.sub(" ", script.get_text())
        for slot, body in _SLOT_SCRIPT_RE.findall(source):
            codes = _read_codes(body)
            if not codes or any(code not in text for code in codes):
                raise SigaaParseError(f"Horário {slot} ilegível na grade do relatório.")
            slots.setdefault(slot, []).extend(codes)

    for slot, codes in slots.items():
        cell = report.find(id=slot)
        if not isinstance(cell, Tag):
            continue
        current = clean_text(cell).replace(_EMPTY_SLOT, "").split()
        cell.clear()
        for index, code in enumerate(dict.fromkeys([*current, *codes])):
            if index:
                cell.append(page.new_tag("br"))
            cell.append(code)


def _read_codes(source: str) -> list[str]:
    text = " ".join(
        single or double for single, double in _JS_STRING_RE.findall(source)
    )
    words = BeautifulSoup(text, "lxml").get_text(" ").replace(",", " ").split()
    return [word for word in words if word != _EMPTY_SLOT]


def _sanitize(report: Tag) -> None:
    for node in report.select(_DROP_SELECTOR):
        node.decompose()
    for comment in report.find_all(string=lambda text: isinstance(text, Comment)):
        comment.extract()
    for tag in [report, *report.find_all(True)]:
        if not _TAG_RE.fullmatch(tag.name):
            tag.unwrap()
            continue
        source = str(tag.get("src") or "")
        tag.attrs = {
            key: value for key, value in tag.attrs.items() if _ATTR_RE.fullmatch(key)
        }
        if tag.name == "img":
            if source not in _IMAGES:
                tag.decompose()
                continue
            name, tag["alt"] = _IMAGES[source]
            tag["src"] = _read_image(name)
        elif tag.name == "style":
            tag.string = _UNSAFE_CSS_RE.sub("", tag.get_text())
        elif "style" in tag.attrs:
            cleaned = _UNSAFE_CSS_RE.sub("", str(tag["style"])).strip()
            if cleaned:
                tag["style"] = cleaned
            else:
                del tag["style"]


@cache
def _read_style(name: str) -> str:
    return (_ASSETS / name).read_text(encoding="utf-8")


@cache
def _read_image(name: str) -> str:
    path = _ASSETS / name
    content = b64encode(path.read_bytes()).decode("ascii")
    return f"data:{_MIME_TYPES[path.suffix]};base64,{content}"
