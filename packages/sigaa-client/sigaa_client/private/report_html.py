import asyncio
import re
from base64 import b64encode
from dataclasses import dataclass
from enum import Enum, auto
from io import BytesIO
from sys import getsizeof
from threading import Lock
from time import monotonic
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup, Comment, Doctype, Tag
from PIL import Image, UnidentifiedImageError

from ..config import (
    REPORT_IMAGES,
    REPORT_JAWR_BUNDLES,
    REPORT_JAWR_CSS_MAPPING,
    REPORT_JAWR_LOADER_PATH,
    REPORT_JAWR_STYLES,
    REPORT_STYLES,
    SIGAA_BASE_URL,
    SIGAA_CHARSET,
)
from ..exceptions import SigaaParseError
from .session import Session

IGNORED_SELECTOR = (
    ".voltar, .naoImprimir, iframe, object, embed, template, "
    "noscript, svg, math, textarea, button, select"
)
JS_COMMENT_RE = re.compile(r"//[^\r\n]*|/\*.*?\*/", re.DOTALL)

_CACHE_TTL_SECONDS = 3600.0
_MAX_CACHE_ENTRIES = 64
_MAX_CACHE_BYTES = 8 * 1024 * 1024
_MAX_CSS_BYTES = 512 * 1024
_MAX_LOADER_BYTES = 512 * 1024
_MAX_IMAGE_BYTES = 2 * 1024 * 1024
_MAX_INLINED_CHARS = 4_000_000

_JAWR_RE = re.compile(
    r"""JAWR\.loader\.style\(\s*(?P<nq>['"])(?P<name>[^'"]+)(?P=nq)\s*,\s*"""
    r"""(?P<mq>['"])(?P<media>all|print)(?P=mq)"""
)
_JAWR_CSS_BUNDLES_MARKER = "JAWR.loader.cssbundles="
_JAWR_CSS_MAPPING_RE = re.compile(
    r"""JAWR\.loader\.cssmapping\s*=\s*(?P<q>['"])(?P<mapping>/[\w/-]+)(?P=q)"""
)
_JAWR_BUNDLE_ENTRY_RE = re.compile(
    r"""r\(\s*(?P<nq>['"])(?P<name>[^'"]+)(?P=nq)\s*,\s*"""
    r"""(?P<pq>['"])(?P<prefix>/[\w-]+/)(?P=pq)"""
)
_BUNDLE_RE = re.compile(r"/sigaa/cssBundles/[\w-]+/bundles/css/sigaa\.css")
_SHARED_BUNDLE_RE = re.compile(r"/shared/cssBundles/[\w-]+/bundles/css/sigaa_base\.css")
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
_PAGE_STYLE = "@page { size: A4 portrait; margin: 10mm; }"

_asset_cache: dict[str, tuple[float, str]] = {}
_cache_lock = Lock()


@dataclass(frozen=True)
class ResourceRef:
    target: str
    jawr_bundle: bool = False


class _FetchStatus(Enum):
    CANCELLED = auto()
    FAILED = auto()


_pending: dict[
    tuple[asyncio.AbstractEventLoop, ResourceRef], asyncio.Future[str | _FetchStatus]
] = {}


def clear_asset_cache() -> None:
    with _cache_lock:
        _asset_cache.clear()


def _cached(key: str) -> str | None:
    with _cache_lock:
        entry = _asset_cache.get(key)
        return entry[1] if entry and monotonic() < entry[0] else None


def _entry_bytes(key: str, entry: tuple[float, str]) -> int:
    expires, value = entry
    return getsizeof(key) + getsizeof(entry) + getsizeof(expires) + getsizeof(value)


def _cache_asset(key: str, value: str) -> None:
    with _cache_lock:
        entry = (monotonic() + _CACHE_TTL_SECONDS, value)
        _asset_cache.pop(key, None)
        if _entry_bytes(key, entry) + getsizeof(_asset_cache) > _MAX_CACHE_BYTES:
            return
        _asset_cache[key] = entry
        # Recalcula só na escrita, sobre no máximo 65 entradas.
        used = getsizeof(_asset_cache) + sum(
            _entry_bytes(k, v) for k, v in _asset_cache.items()
        )
        while _asset_cache and (
            len(_asset_cache) > _MAX_CACHE_ENTRIES or used > _MAX_CACHE_BYTES
        ):
            oldest = next(iter(_asset_cache))
            used -= _entry_bytes(oldest, _asset_cache.pop(oldest))


def _ensure_ok(response: httpx.Response) -> None:
    if response.is_error:
        response.raise_for_status()
    if response.is_redirect:
        raise SigaaParseError("Redirecionamento inesperado ao buscar recurso.")


def _decode(response: httpx.Response) -> str:
    return (
        response.text
        if response.charset_encoding
        else response.content.decode(SIGAA_CHARSET)
    )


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


def _parse_jawr_bundles(source: str) -> dict[str, str]:
    start = source.find(_JAWR_CSS_BUNDLES_MARKER)
    if start == -1:
        raise SigaaParseError("Mapa de estilos JAWR ausente no SIGAA.")
    mapping_match = _JAWR_CSS_MAPPING_RE.search(source)
    mapping = mapping_match["mapping"] if mapping_match else REPORT_JAWR_CSS_MAPPING
    bundles: dict[str, str] = {}
    for match in _JAWR_BUNDLE_ENTRY_RE.finditer(
        source, start + len(_JAWR_CSS_BUNDLES_MARKER)
    ):
        name = match["name"]
        if name in REPORT_JAWR_BUNDLES and name not in bundles:
            resolved = _path(
                f"{mapping.rstrip('/')}/{match['prefix'].strip('/')}{name}"
            )
            if not _SHARED_BUNDLE_RE.fullmatch(resolved):
                raise SigaaParseError("Caminho de estilo JAWR inválido no SIGAA.")
            bundles[name] = resolved
    return bundles


async def _resolve_jawr_bundle(session: Session, name: str) -> str:
    response = await session.get_static(REPORT_JAWR_LOADER_PATH)
    _ensure_ok(response)
    if len(response.content) > _MAX_LOADER_BYTES:
        raise SigaaParseError("Loader JAWR excede o tamanho permitido.")
    path = _parse_jawr_bundles(_decode(response)).get(name)
    if not path:
        raise SigaaParseError("Estilo JAWR ausente no mapa do SIGAA.")
    _cache_asset(name, path)
    return path


async def _resource(session: Session, path: str) -> str:
    response = await session.get_static(path)
    _ensure_ok(response)
    if path not in REPORT_IMAGES:
        if len(response.content) > _MAX_CSS_BYTES:
            raise SigaaParseError("Folha de estilos excede o tamanho permitido.")
        if (
            not response.headers.get("content-type", "").lower().startswith("text/css")
            or not response.content.strip()
        ):
            raise SigaaParseError("Folha de estilos indisponível no SIGAA.")
        return _css(_decode(response))
    if len(response.content) > _MAX_IMAGE_BYTES:
        raise SigaaParseError("Imagem do relatório excede o tamanho permitido.")
    try:
        with Image.open(
            BytesIO(response.content), formats=("GIF", "JPEG", "PNG")
        ) as image:
            mime = image.get_format_mimetype()
            image.load()
    except UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError:
        raise SigaaParseError("Imagem do relatório inválida.") from None
    return f"data:{mime};base64,{b64encode(response.content).decode('ascii')}"


async def _fetch_asset(session: Session, path: str, *, refresh: bool = False) -> str:
    cached = _cached(path)
    if not refresh and cached is not None:
        return cached
    value = await _resource(session, path)
    _cache_asset(path, value)
    return value


async def _fetch_ref(session: Session, ref: ResourceRef) -> str:
    loop = asyncio.get_running_loop()
    key = (loop, ref)
    while pending := _pending.get(key):
        value = await asyncio.shield(pending)
        if isinstance(value, str):
            return value
        if value is _FetchStatus.FAILED:
            raise SigaaParseError("Recurso público indisponível no SIGAA.")
        # Quem iniciou a busca foi cancelado. Outro pedido assume com seu próprio cliente.
    pending = _pending[key] = loop.create_future()
    # Publica apenas o conteúdo validado ou o estado da busca, nunca a exceção de outro pedido.
    result: str | _FetchStatus = _FetchStatus.FAILED
    try:
        result = await _resolve_ref(session, ref)
        return result
    except asyncio.CancelledError:
        result = _FetchStatus.CANCELLED
        raise
    finally:
        del _pending[key]
        pending.set_result(result)


async def _resolve_ref(session: Session, ref: ResourceRef) -> str:
    if not ref.jawr_bundle:
        return await _fetch_asset(session, ref.target)
    cached_path = _cached(ref.target)
    path = cached_path or await _resolve_jawr_bundle(session, ref.target)
    try:
        return await _fetch_asset(session, path)
    except httpx.HTTPStatusError as error:
        if error.response.status_code != 404 or cached_path is None:
            raise
        with _cache_lock:
            _asset_cache.pop(path, None)
        refreshed = await _resolve_jawr_bundle(session, ref.target)
        if refreshed == path:
            raise
        return await _fetch_asset(session, refreshed, refresh=True)


def _stylesheets(soup: BeautifulSoup) -> dict[int, ResourceRef]:
    # O atestado referencia as folhas compartilhadas pelo loader JAWR.
    refs: dict[int, ResourceRef] = {}
    for script in soup.find_all("script"):
        source = JS_COMMENT_RE.sub(" ", script.get_text())
        for match in _JAWR_RE.finditer(source):
            name = match["name"]
            if name in REPORT_JAWR_STYLES:
                ref = ResourceRef(REPORT_JAWR_STYLES[name])
            elif name in REPORT_JAWR_BUNDLES:
                ref = ResourceRef(name, jawr_bundle=True)
            else:
                raise SigaaParseError("Estilo JAWR desconhecido no relatório.")
            style = soup.new_tag("style", media=match["media"])
            script.insert_before(style)
            refs[id(style)] = ref
        script.decompose()
    return refs


def sanitize_report(soup: BeautifulSoup) -> list[tuple[Tag, ResourceRef]]:
    for node in soup.select(IGNORED_SELECTOR):
        node.decompose()
    jawr_refs = _stylesheets(soup)
    for node in soup.find_all(string=lambda s: isinstance(s, Comment)):
        node.extract()
    resources: list[tuple[Tag, ResourceRef]] = []
    for node in soup.find_all(True):
        if id(node) in jawr_refs:
            resources.append((node, jawr_refs[id(node)]))
        elif node.name == "link" and "stylesheet" in node.get("rel", []):
            path = _path(str(node.get("href", "")))
            if not (
                path in REPORT_STYLES
                or _BUNDLE_RE.fullmatch(path)
                or _SHARED_BUNDLE_RE.fullmatch(path)
                or _RICHFACES_RE.fullmatch(path)
            ):
                raise SigaaParseError("Folha de estilos não permitida no relatório.")
            node.name = "style"
            resources.append((node, ResourceRef(path)))
        elif node.name == "img":
            path = _path(str(node.get("src", "")))
            if path not in REPORT_IMAGES:
                raise SigaaParseError("Imagem não permitida no relatório.")
            resources.append((node, ResourceRef(path)))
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
    if not any(ref.target.endswith("ufrn_relatorio.css") for _, ref in resources):
        raise SigaaParseError("Estilos do relatório ausentes no SIGAA.")
    if not soup.head or not soup.html:
        raise SigaaParseError("Cabeçalho HTML ausente no relatório.")
    return resources


async def inline_resources(
    session: Session, soup: BeautifulSoup, resources: list[tuple[Tag, ResourceRef]]
) -> str:
    refs = list(dict.fromkeys(ref for _, ref in resources))
    results = await asyncio.gather(
        *(_fetch_ref(session, ref) for ref in refs), return_exceptions=True
    )
    resolved: dict[ResourceRef, str] = {}
    for ref, value in zip(refs, results, strict=True):
        if isinstance(value, BaseException):
            raise value
        resolved[ref] = value
    if sum(len(resolved[ref]) for _, ref in resources) > _MAX_INLINED_CHARS:
        raise SigaaParseError("Recursos incorporados excedem o tamanho permitido.")
    for node, ref in resources:
        value = resolved[ref]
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
    page.string = _PAGE_STYLE
    head.append(page)
    # lxml pode inventar um doctype. Serializa somente o declarado na entrada.
    doctype = next((n for n in soup.contents if isinstance(n, Doctype)), None)
    return (doctype.output_ready() if doctype else "") + str(soup.html)
