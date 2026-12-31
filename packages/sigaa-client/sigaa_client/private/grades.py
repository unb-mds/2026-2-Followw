import re

from bs4 import BeautifulSoup

from ..config import DASHBOARD_PATH
from ..exceptions import GradesUnavailable, SigaaParseError
from ..models import ClassroomGrade, Grade
from ..utils.jsf import build_menu_action, read_form, read_viewstate
from ..utils.parse_context import capture_parse_error, html_page
from ..utils.parsing import clean_text, lookup_key, parse_datetime
from .session import Session

GRADES_FORM_ID = "menu:form_menu_discente"
GRADES_MENU_ACTION = (
    "menu_form_menu_discente_discente_menu:A]#{ relatorioNotasAluno.gerarRelatorio }"
)
GRADES_REPORT_TITLE = "Relatório de Notas do(a) Aluno(a)"
GRADES_RESULT_LABEL = "Resultado"
_UNAVAILABLE_TEXT = "nao e possivel consultar suas notas no momento"
_PROCESSING_TEXT = "processamento das matriculas"
_SEMESTER_RE = re.compile(r"\d{4}\.\d")
_NO_GRADE = ("", "-", "--")


async def _open_grades(session: Session, allow_renewal: bool) -> str:
    page = await session.get(DASHBOARD_PATH, allow_renewal=allow_renewal)
    with capture_parse_error(page):
        form = read_form(BeautifulSoup(page.text, "lxml"), GRADES_FORM_ID)
        # Falha antes do postback: sem ViewState, o SIGAA devolveria outra tela.
        read_viewstate(form)
        action, payload = build_menu_action(form, GRADES_MENU_ACTION)
    response = await session.post(action, data=payload, allow_renewal=allow_renewal)
    return html_page(response)


def _parse_grades(soup: BeautifulSoup) -> list[ClassroomGrade]:
    title = soup.find(
        lambda tag: tag.name == "h3" and clean_text(tag) == GRADES_REPORT_TITLE
    )
    if title is None:
        if any(
            _UNAVAILABLE_TEXT in (text := lookup_key(clean_text(item)))
            and _PROCESSING_TEXT in text
            for item in soup.select("ul.erros li")
        ):
            raise GradesUnavailable(
                "O SIGAA informou que o relatório de notas está indisponível."
            )
        raise SigaaParseError("Título do relatório de notas não encontrado.")

    grades: dict[tuple[str, str], tuple[str, set[Grade | None]]] = {}
    for table in soup.select("table.tabelaRelatorio"):
        caption = table.find("caption")
        semester = clean_text(caption) if caption else None
        if semester is not None and not _SEMESTER_RE.fullmatch(semester):
            raise SigaaParseError("Semestre ausente ou inválido no relatório de notas.")
        header = table.find("tr")
        labels = [clean_text(cell) for cell in header.find_all("th")] if header else []
        prefix = ["codigo", "disciplina"]
        if semester is None:
            prefix = ["inicio", "fim", *prefix]
        columns = [lookup_key(label) for label in labels[: len(prefix)]]
        if columns != prefix or GRADES_RESULT_LABEL not in labels:
            raise SigaaParseError(
                "Colunas de código, disciplina ou resultado ausentes nas notas."
            )
        # O SIGAA omite células de avaliações não lançadas: contar o resultado do fim.
        code_index = prefix.index("codigo")
        from_end = len(labels) - labels.index(GRADES_RESULT_LABEL)
        for row in table.select("tbody tr"):
            cells = row.find_all("td", recursive=False)
            if len(cells) < len(prefix) + from_end:
                raise SigaaParseError("Linha incompleta no relatório de notas.")
            code = clean_text(cells[code_index]).upper()
            period = semester or _month_year_semester(clean_text(cells[0]))
            if not code:
                raise SigaaParseError(f"Código ausente nas notas de `{period}`.")
            key = (code, period)
            name = clean_text(cells[code_index + 1])
            grade = _grade(clean_text(cells[-from_end]))
            previous_name, results = grades.setdefault(key, (name, set()))
            if previous_name != name:
                raise SigaaParseError(
                    f"Mesmo código para disciplinas diferentes nas notas de `{period}`."
                )
            results.add(grade)
    return [
        ClassroomGrade(
            subject_code=code,
            semester=period,
            grade=next(iter(results)) if len(results) == 1 else None,
            conflicting_grades=frozenset(results) if len(results) > 1 else frozenset(),
        )
        for (code, period), (_, results) in grades.items()
    ]


def _month_year_semester(value: str) -> str:
    # A pós-graduação informa o mês de início em vez do semestre.
    start = parse_datetime(value, "%m/%Y", "de início no relatório de notas")
    return f"{start.year:04d}.{1 if start.month <= 6 else 2}"


def _grade(value: str) -> Grade | None:
    if value in _NO_GRADE:
        return None
    try:
        return Grade(value)
    except ValueError:
        raise SigaaParseError(f"Menção `{value}` desconhecida nas notas.") from None
