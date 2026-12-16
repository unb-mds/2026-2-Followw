import asyncio
import re
from base64 import b64encode
from io import BytesIO
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup, Comment, Doctype, Tag
from PIL import Image, UnidentifiedImageError

from ..config import REPORT_IMAGES, REPORT_JAWR_STYLES, REPORT_STYLES, SIGAA_BASE_URL
from ..exceptions import SigaaParseError
from .session import Session

_JAWR_RE = re.compile(
    r"""JAWR\.loader\.style\(\s*['"]([^'"]+)['"]\s*,\s*['"](all|print)['"]"""
)
_BUNDLE_RE = re.compile(r"/sigaa/cssBundles/[\w-]+/bundles/css/sigaa\.css")
_RICHFACES_RE = re.compile(
    r"/sigaa/a4j/s/[\w.]+/richfaces/renderkit/html/css/(?:basic|extended)_classes\.xcss/DATB/[\w-]+\.jsf"
)
_CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
_EXTERNAL_RE = re.compile(
    r"""@import\s+[^;]*;|url\s*\((?:[^)'"]|'[^']*'|"[^"]*")*\)""", re.IGNORECASE
)
_UNSAFE_RE = re.compile(
    r"</|@import|url\s*\(|expression\s*\(|javascript:|image-set\s*\(", re.IGNORECASE
)
_TAGS = frozenset(
    [
        "html",
        "head",
        "title",
        "style",
        "body",
        "div",
        "span",
        "p",
        "a",
        "img",
        "br",
        "hr",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "b",
        "i",
        "strong",
        "em",
        "u",
        "small",
        "sub",
        "sup",
        "font",
        "center",
        "ul",
        "ol",
        "li",
        "dl",
        "dt",
        "dd",
        "table",
        "caption",
        "colgroup",
        "col",
        "thead",
        "tbody",
        "tfoot",
        "tr",
        "td",
        "th",
        "abbr",
        "address",
        "blockquote",
        "pre",
        "code",
        "label",
    ]
)
_ATTRS = frozenset(
    [
        "id",
        "class",
        "style",
        "lang",
        "dir",
        "title",
        "alt",
        "align",
        "valign",
        "width",
        "height",
        "border",
        "cellpadding",
        "cellspacing",
        "rowspan",
        "colspan",
        "scope",
        "headers",
        "span",
        "bgcolor",
        "color",
        "face",
        "size",
        "nowrap",
        "role",
        "aria-label",
        "aria-labelledby",
        "aria-describedby",
        "media",
    ]
)
_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"


def _css(value: str) -> str:
    css = _CSS_COMMENT_RE.sub(" ", value)
    css = _EXTERNAL_RE.sub("", css)
    if _UNSAFE_RE.search(css):
        raise SigaaParseError("Estilo não permitido no relatório.")
    return css


def _path(raw: str) -> str:
    try:
        url = urlsplit(urljoin(SIGAA_BASE_URL, raw))
    except ValueError:
        raise SigaaParseError("URL de recurso inválida no relatório.") from None
    if f"{url.scheme}://{url.netloc}" != SIGAA_BASE_URL or url.query or url.fragment:
        raise SigaaParseError("Origem de recurso não permitida no relatório.")
    return url.path


async def _resource(session: Session, path: str) -> str:
    response = await session.get(path, follow_redirects=False, allow_renewal=False)
    if path not in REPORT_IMAGES:
        if (
            not response.headers.get("content-type", "").lower().startswith("text/css")
            or not response.content.strip()
        ):
            raise SigaaParseError("Folha de estilos indisponível no SIGAA.")
        return _css(response.text)
    try:
        with Image.open(
            BytesIO(response.content), formats=("GIF", "JPEG", "PNG")
        ) as image:
            mime = image.get_format_mimetype()
            image.load()
    except UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError:
        raise SigaaParseError("Imagem do relatório inválida.") from None
    return f"data:{mime};base64,{b64encode(response.content).decode('ascii')}"


def _stylesheets(soup: BeautifulSoup) -> None:
    # O atestado referencia as folhas compartilhadas pelo loader JAWR.
    for script in soup.find_all("script"):
        for name, media in _JAWR_RE.findall(script.string or ""):
            path = REPORT_JAWR_STYLES.get(name)
            if not path:
                raise SigaaParseError("Estilo JAWR desconhecido no relatório.")
            script.insert_before(
                soup.new_tag("link", rel="stylesheet", href=path, media=media)
            )
        script.decompose()


async def local_html(session: Session, soup: BeautifulSoup, *, margin_mm: int) -> str:
    _stylesheets(soup)
    for node in soup.find_all(string=lambda s: isinstance(s, Comment)):
        node.extract()
    for node in soup.select(
        "iframe, object, embed, template, noscript, svg, math, textarea, button, select"
    ):
        node.decompose()
    resources: list[tuple[Tag, str]] = []
    for node in soup.find_all(True):
        if node.name == "link" and "stylesheet" in node.get("rel", []):
            path = _path(str(node.get("href", "")))
            if not (
                path in REPORT_STYLES
                or path in REPORT_JAWR_STYLES.values()
                or _BUNDLE_RE.fullmatch(path)
                or _RICHFACES_RE.fullmatch(path)
            ):
                raise SigaaParseError("Folha de estilos não permitida no relatório.")
            node.name = "style"
            resources.append((node, path))
        elif node.name == "img":
            path = _path(str(node.get("src", "")))
            if path not in REPORT_IMAGES:
                raise SigaaParseError("Imagem não permitida no relatório.")
            resources.append((node, path))
        elif node.name not in _TAGS:
            node.unwrap()
            continue
        elif node.name == "style":
            node.string = _css(node.get_text())
        node.attrs = {k: v for k, v in node.attrs.items() if k in _ATTRS}
        if "style" in node.attrs:
            node["style"] = _css(str(node["style"]))
        if node.name == "a":
            node["href"] = "#"
    paths = list(dict.fromkeys(path for _, path in resources))
    if not any(path.endswith("ufrn_relatorio.css") for path in paths):
        raise SigaaParseError("Estilos do relatório ausentes no SIGAA.")
    results = await asyncio.gather(
        *(_resource(session, path) for path in paths), return_exceptions=True
    )
    assets = dict(zip(paths, results, strict=True))
    for node, path in resources:
        value = assets[path]
        if isinstance(value, BaseException):
            raise value
        if node.name == "img":
            node["src"] = value
        else:
            node.string = value
    head = soup.head
    if not head or not soup.html:
        raise SigaaParseError("Cabeçalho HTML ausente no relatório.")
    head.insert(
        0,
        soup.new_tag(
            "meta", attrs={"http-equiv": "Content-Security-Policy", "content": _CSP}
        ),
    )
    page = soup.new_tag("style")
    page.string = f"@page {{ size: A4 portrait; margin: {margin_mm}mm; }}"
    head.append(page)
    # lxml pode inventar um doctype. Serializa somente o declarado na entrada.
    doctype = next((n for n in soup.contents if isinstance(n, Doctype)), None)
    return (doctype.output_ready() if doctype else "") + str(soup.html)
