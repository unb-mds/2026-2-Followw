from bs4 import BeautifulSoup, Tag

from ..config import PUBLIC_COURSES_PATH
from ..exceptions import SigaaParseError
from ..models import PublicCourse
from ..utils.parse_context import capture_parse_error
from ..utils.parsing import clean_text, lookup_key
from .session import PublicSession

FORM_ID = "formListagemCursos"
_COURSE_FIELD = "nome"
_DEGREE_FIELD = "grau academico"
_SHIFT_FIELD = "turno"
_MODALITY_FIELD = "modalidade"
_LINK_TITLE = "Visualizar Página do Curso"


class PublicCourses:
    def __init__(self, session: PublicSession) -> None:
        self._session = session

    async def list_courses(self) -> list[PublicCourse]:
        soup = await self._session.retry(
            lambda: self._session.open(PUBLIC_COURSES_PATH)
        )
        with capture_parse_error(soup):
            return _parse_courses(soup)


def _parse_courses(soup: BeautifulSoup) -> list[PublicCourse]:
    form = soup.find("form", id=FORM_ID)
    table = form.find("table", class_="listagem") if isinstance(form, Tag) else None
    if not isinstance(table, Tag):
        raise SigaaParseError("Tabela de cursos não encontrada na lista pública.")

    columns = [lookup_key(clean_text(th)) for th in table.select("thead th")]
    courses: list[PublicCourse] = []
    unit_code: str | None = None
    for row in table.select("tbody tr"):
        header = row.find("td", class_="subFormulario")
        if isinstance(header, Tag):
            unit_code = clean_text(header).partition(" - ")[0] or None
            continue
        anchor = row.find("a", title=_LINK_TITLE)
        if not isinstance(anchor, Tag):
            continue
        if unit_code is None:
            raise SigaaParseError("Curso da lista pública sem unidade no cabeçalho.")
        fields: dict[str, str] = {}
        for column, cell in zip(columns, row.find_all("td", recursive=False)):
            fields.setdefault(column, clean_text(cell))
        courses.append(
            PublicCourse(
                sigaa_id=_course_id(anchor),
                name=_required(fields, _COURSE_FIELD),
                degree=fields.get(_DEGREE_FIELD) or None,
                shift=fields.get(_SHIFT_FIELD) or None,
                modality=fields.get(_MODALITY_FIELD) or None,
                unit_code=unit_code,
            )
        )
    if not courses:
        raise SigaaParseError("Nenhum curso na lista pública.")
    return courses


def _course_id(anchor: Tag) -> int:
    query = str(anchor.get("href") or "").partition("?")[2]
    for pair in query.split("&"):
        key, _, value = pair.partition("=")
        if key == "id" and value.isdigit():
            return int(value)
    raise SigaaParseError(f"Link do curso sem id: {anchor.get('href')}.")


def _required(fields: dict[str, str], label: str) -> str:
    if not (value := fields.get(label)):
        raise SigaaParseError(f"Campo `{label}` ausente na lista de cursos.")
    return value
