import re

from bs4 import BeautifulSoup, Tag

from ..exceptions import DocumentUnavailable, SigaaParseError
from ..utils.parsing import clean_text, lookup_key
from .classrooms import _parse_grades
from .report_html import local_html
from .session import Session

_DATE_RE = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")
_STUDENT_RE = re.compile(r"aluno\(a\):\s*.+?\s+-\s+(\d+)\b")
_REGISTRATION_RE = re.compile(r"matricula:\s*(\d+)\b")
_VERIFICATION_RE = re.compile(r"codigo de verificacao\s*:?\s*([a-z0-9]{6,})\b")
_TOTAL_RE = re.compile(r"turmas matriculadas:\s*(\d+)\b")
_SLOT_RE = re.compile(r"^[1-7]_\d+$")
_ASSIGNMENT_RE = re.compile(
    r"""document\.getElementById\(\s*['"]([1-7]_\d+)['"]\s*\)\s*;\s*"""
    r"""if\s*\(\s*elem\s*\)\s*\{?\s*elem\.innerHTML\s*=\s*['"]([\w.-]+)['"]"""
)


def _required(root: Tag, selector: str) -> Tag:
    matches = root.select(selector)
    if len(matches) != 1:
        raise SigaaParseError(
            f"Elemento único {selector} ausente ou duplicado no relatório."
        )
    return matches[0]


def _report(html: str, registration: str, identity: re.Pattern[str]) -> BeautifulSoup:
    soup = BeautifulSoup(html, "lxml")
    if soup.select_one('input[type="password"], form#fm1'):
        raise SigaaParseError("Tela de login recebida em lugar do relatório.")
    if soup.select_one("ul.erros li, .mensagemErro, #painel-erros li"):
        raise DocumentUnavailable("O SIGAA recusou a emissão do relatório.")
    report = _required(soup, "#relatorio")
    info = _required(report, "#identificacao")
    students = identity.findall(lookup_key(clean_text(info)))
    if students != [registration]:
        raise SigaaParseError(
            "Matrícula ausente ou divergente na identificação do relatório."
        )
    header = _required(soup, "#relatorio-cabecalho")
    if not _DATE_RE.search(clean_text(header)) or not clean_text(
        _required(soup, "#relatorio-rodape")
    ):
        raise SigaaParseError("Data de emissão ou rodapé ausente no relatório.")
    _required(header, "#ufrn img")
    _required(header, "#sinfo img")
    return soup


async def prepare_grades(session: Session, html: str, registration: str) -> str:
    soup = _report(html, registration, _STUDENT_RE)
    report = _required(soup, "#relatorio")
    if not _parse_grades(report) or any(
        not table.select_one("tbody tr")
        for table in report.select("table.tabelaRelatorio")
    ):
        raise SigaaParseError("Relatório de notas sem disciplinas.")
    return await local_html(session, soup, margin_mm=10)


async def prepare_enrollment(session: Session, html: str, registration: str) -> str:
    soup = _report(html, registration, _REGISTRATION_RE)
    report = _required(soup, "#relatorio")
    if lookup_key(clean_text(_required(report, "h3"))) != "atestado de matricula":
        raise SigaaParseError("Título do atestado de matrícula não encontrado.")
    verification = lookup_key(clean_text(_required(report, "#autenticacao")))
    if not _VERIFICATION_RE.search(verification):
        raise SigaaParseError("Código de verificação ausente no atestado.")
    total = _TOTAL_RE.search(lookup_key(clean_text(report)))
    table = _required(report, "#matriculas")
    codes = set()
    rows = table.select("tr:has(td)")
    for row in rows:
        cells = row.find_all("td", recursive=False)
        if len(cells) < 5 or not clean_text(cells[1]):
            raise SigaaParseError("Linha incompleta na tabela de matrículas.")
        code = clean_text(_required(row, "td.codigo"))
        status = lookup_key(clean_text(_required(row, "td.status")))
        if not code or not status or not clean_text(_required(row, "td.turma")):
            raise SigaaParseError("Código, situação ou turma ausente no atestado.")
        if status.startswith("matriculad") and clean_text(_required(row, "td.horario")):
            codes.add(code)
    if not total or not rows or int(total[1]) != len(rows):
        raise SigaaParseError("Quantidade de turmas inconsistente no atestado.")
    _fill_schedule(soup, report, codes)
    return await local_html(session, soup, margin_mm=12)


def _fill_schedule(soup: BeautifulSoup, report: Tag, codes: set[str]) -> None:
    grid = report.select_one("#horario")
    if grid is None:
        if codes:
            raise SigaaParseError("Grade horária ausente no atestado.")
        return
    # Só interpreta as atribuições de texto do SIGAA, nunca executa o script.
    for script in soup.find_all("script"):
        source = script.string or ""
        assignments = _ASSIGNMENT_RE.findall(source)
        if (
            "innerHTML" in source
            and "getElementById" in source
            and source.count("elem.innerHTML") != len(assignments)
        ):
            raise SigaaParseError("Preenchimento da grade horária não reconhecido.")
        for slot, code in assignments:
            cell = _required(grid, f'[id="{slot}"]')
            if code not in codes:
                raise SigaaParseError("Disciplina da grade ausente no atestado.")
            if clean_text(cell) not in ("", "---", code):
                raise SigaaParseError(
                    "Horário com disciplinas conflitantes no atestado."
                )
            cell.string = code
    filled = {
        clean_text(cell)
        for cell in grid.find_all(id=_SLOT_RE)
        if clean_text(cell) not in ("", "---")
    }
    if filled != codes:
        raise SigaaParseError("Grade horária incompleta ou inconsistente no atestado.")
