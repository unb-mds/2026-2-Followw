import re

from bs4 import BeautifulSoup, Tag

from ..config import PUBLIC_CURRICULA_PATH
from ..exceptions import SigaaParseError, SigaaSearchError
from ..models import Curriculum, CurriculumPeriod, CurriculumSummary, SubjectDetails
from ..utils.jsf import build_postback, link_params, read_form, read_viewstate
from ..utils.parse_context import capture_parse_error
from ..utils.parsing import clean_text, lookup_key
from .session import PublicSession
from .subject_details import parse_subject_details

FORM_ID = "formCurriculosCurso"
DETAILS_FORM_ID = "formulario"
DETAIL_TITLE = "Visualizar Estrutura Curricular"
SUBJECT_DETAIL_TITLE = "Visualizar Detalhes do Componente"
_SUMMARY_RE = re.compile(r"Detalhes da Estrutura Curricular (.+), Criado em (\d{4})")
_PERIOD_RE = re.compile(r"semestre(\d+)$")
_SUBJECT_RE = re.compile(r"(\S+) - .+ - (\d+)h")
_SEMESTER_RE = re.compile(r"\d{4}\.\d")
_COUNT_RE = re.compile(r"(\d+) estruturas curriculares disponiveis")
_SHIFT_SEPARATOR_RE = re.compile(r"\s*(?:,|\be\b)\s*")
_SHIFT_NAMES = {"matutino", "vespertino", "noturno", "integral"}
# A trilha fica entre a modalidade e o turno: `CURSO/UNID - Grau - Presencial - TRILHA - D`.
_TRACK_RE = re.compile(
    r" - (?:Presencial|[AÀ] Distância) - (.+) - [DN]$", re.IGNORECASE
)
_HOURS_RE = re.compile(r"(\d*)h")
_DEADLINE_RE = re.compile(r"minimo:(?: (\d+))? medio:(?: (\d+))? maximo:(?: (\d+))?")
_DEADLINE_LABEL = "prazo para conclusao (em semestres)"
_WORKLOAD_LABELS = {
    "total_workload": "total minima",
    "required_workload": "total",
    "optional_min_workload": "carga horaria optativa minima",
    "complementary_min_workload": "carga horaria complementar minima",
    "elective_max_workload": "carga horaria maxima de componentes eletivos",
    "period_max_workload": "carga horaria maxima por periodo letivo",
    "period_min_workload": "carga horaria minima por periodo letivo",
}


def _parse_shift(text: str) -> str | None:
    label = lookup_key(text).rsplit(" - ", 1)[-1]
    if label in {"", "turno indefinido"}:
        return None
    shifts = set(_SHIFT_SEPARATOR_RE.split(label))
    if not shifts <= _SHIFT_NAMES:
        raise SigaaParseError(f"Turno desconhecido na lista de currículos: {text}.")
    return "N" if "noturno" in shifts else "D"


class PublicCurricula:
    def __init__(self, session: PublicSession) -> None:
        self._session = session

    async def list_curricula(self, course_sigaa_id: int) -> list[CurriculumSummary]:
        soup = await self._session.open(_list_path(course_sigaa_id))
        with capture_parse_error(soup):
            return [item for item, _ in _parse_list(soup, course_sigaa_id)]

    async def get_curriculum(self, course_sigaa_id: int, sigaa_id: int) -> Curriculum:
        soup, summary = await self._session.retry(
            lambda: self._open(course_sigaa_id, sigaa_id)
        )
        with capture_parse_error(soup):
            return _parse_details(soup, summary)

    async def get_subject_details(
        self, course_sigaa_id: int, sigaa_id: int, code: str
    ) -> SubjectDetails:
        """O resumo pelo link da matriz: componentes inativos não saem na busca."""
        return await self._session.retry(
            lambda: self._open_subject(course_sigaa_id, sigaa_id, code)
        )

    async def _open(
        self, course_sigaa_id: int, sigaa_id: int
    ) -> tuple[BeautifulSoup, CurriculumSummary]:
        soup = await self._session.open(_list_path(course_sigaa_id))
        with capture_parse_error(soup):
            for summary, anchor in _parse_list(soup, course_sigaa_id):
                if summary.sigaa_id == sigaa_id:
                    form = read_form(soup, FORM_ID)
                    action, payload = build_postback(
                        form, link_params(anchor), read_viewstate(form)
                    )
                    break
            else:
                raise SigaaSearchError(
                    f"Currículo {sigaa_id} não encontrado no curso {course_sigaa_id}."
                )
        return await self._session.submit(action, payload), summary

    async def _open_subject(
        self, course_sigaa_id: int, sigaa_id: int, code: str
    ) -> SubjectDetails:
        soup, _ = await self._open(course_sigaa_id, sigaa_id)
        with capture_parse_error(soup):
            form = read_form(soup, DETAILS_FORM_ID)
            for anchor in form.find_all("a", title=SUBJECT_DETAIL_TITLE):
                row = anchor.find_parent("tr")
                cell = row.find("td") if isinstance(row, Tag) else None
                match = (
                    _SUBJECT_RE.fullmatch(clean_text(cell))
                    if isinstance(cell, Tag)
                    else None
                )
                if match and match[1] == code:
                    action, payload = build_postback(
                        form, link_params(anchor), read_viewstate(form)
                    )
                    hours = int(match[2])
                    break
            else:
                raise SigaaSearchError(
                    f"Componente {code} sem detalhes no currículo {sigaa_id}."
                )
        details = await self._session.submit(action, payload)
        with capture_parse_error(details):
            return parse_subject_details(details, code, hours)


def _list_path(course_sigaa_id: int) -> str:
    if course_sigaa_id <= 0:
        raise SigaaSearchError("O id do curso deve ser positivo.")
    return f"{PUBLIC_CURRICULA_PATH}?lc=pt_BR&id={course_sigaa_id}"


def _parse_list(
    soup: BeautifulSoup, course_id: int
) -> list[tuple[CurriculumSummary, Tag]]:
    form = read_form(soup, FORM_ID)
    table = form.find("table", id="table_lt")
    if not isinstance(table, Tag):
        raise SigaaParseError(f"Tabela de currículos ausente no curso {course_id}.")
    entries = []
    shift = None
    for row in table.find_all("tr"):
        cells = row.find_all("td", recursive=False)
        if "campos" in row.get("class", []):
            text = clean_text(row)
            # O rodapé com a contagem também vem como "campos".
            if not _COUNT_RE.fullmatch(lookup_key(text)):
                shift = _parse_shift(text)
            continue
        if not cells or len(cells) == 1:
            continue
        anchor = row.find("a", title=DETAIL_TITLE)
        match = _SUMMARY_RE.fullmatch(clean_text(cells[0]))
        identifier = (
            link_params(anchor).get("id", "") if isinstance(anchor, Tag) else ""
        )
        status = lookup_key(clean_text(cells[1]))
        if (
            not match
            or not identifier.isdigit()
            or int(identifier) <= 0
            or status not in {"ativa", "inativa"}
        ):
            raise SigaaParseError(
                f"Linha de currículo inválida no curso {course_id}: {clean_text(row)}"
            )
        entries.append(
            (
                CurriculumSummary(
                    sigaa_id=int(identifier),
                    course_sigaa_id=course_id,
                    code=match[1],
                    created_year=int(match[2]),
                    active=status == "ativa",
                    shift=shift,
                ),
                anchor,
            )
        )
    count = _COUNT_RE.search(lookup_key(clean_text(table)))
    if not count or int(count[1]) != len(entries):
        raise SigaaParseError(
            f"Contagem da lista de currículos ausente ou divergente no curso {course_id}."
        )
    return entries


def _parse_details(soup: BeautifulSoup, summary: CurriculumSummary) -> Curriculum:
    form = read_form(soup, DETAILS_FORM_ID)
    metadata = {}
    for row in form.select("table.formulario > tr, table.formulario > tbody > tr"):
        label = row.find("th", recursive=False)
        value = row.find("td", recursive=False)
        if label and value:
            metadata[lookup_key(clean_text(label)).rstrip(":")] = clean_text(value)
    code = metadata.get("codigo")
    semester = metadata.get("periodo letivo de entrada em vigor", "")
    matrix = metadata.get("matriz curricular", "")
    if code != summary.code or not _SEMESTER_RE.fullmatch(semester) or not matrix:
        raise SigaaParseError(
            f"Código, matriz ou vigência inválidos nos detalhes do currículo {summary.sigaa_id}."
        )
    limits = _parse_limits(metadata, summary.sigaa_id)
    optional = _parse_subjects(form, "optativas", "optativa")
    complementary = _parse_subjects(form, "complementares", "complementar")
    periods = []
    for section in form.find_all("div", id=_PERIOD_RE):
        period = int(_PERIOD_RE.fullmatch(section["id"])[1])
        if period == 0:
            raise SigaaParseError(
                f"Período zero não suportado na seção {section['id']} do currículo {summary.sigaa_id}; os períodos devem ser positivos."
            )
        periods.append(
            CurriculumPeriod(
                period=period,
                required=_parse_subjects(form, section["id"], "obrigatoria"),
            )
        )
        optional += _parse_subjects(form, section["id"], "optativa")
    if not periods:
        raise SigaaParseError(f"Períodos ausentes no currículo {summary.sigaa_id}.")
    return Curriculum(
        **summary.model_dump(),
        valid_from=semester,
        matrix=matrix,
        track=found[1] if (found := _TRACK_RE.search(matrix)) else None,
        **limits,
        required_by_period=tuple(sorted(periods, key=lambda item: item.period)),
        optional=tuple(dict.fromkeys(optional)),
        complementary=complementary,
    )


def _parse_limits(metadata: dict[str, str], sigaa_id: int) -> dict[str, int | None]:
    limits = {}
    for field, label in _WORKLOAD_LABELS.items():
        match = _HOURS_RE.fullmatch(metadata.get(label, ""))
        if not match:
            raise SigaaParseError(
                f"Carga horária '{label}' ausente ou inválida no currículo {sigaa_id}."
            )
        limits[field] = int(match[1]) if match[1] else None
    deadline = _DEADLINE_RE.fullmatch(
        lookup_key(metadata.get(_DEADLINE_LABEL, "").replace("&nbsp", " "))
    )
    if not deadline:
        raise SigaaParseError(
            f"Prazo para conclusão ausente ou inválido no currículo {sigaa_id}."
        )
    limits["min_semesters"], limits["avg_semesters"], limits["max_semesters"] = (
        int(value) if value else None for value in deadline.groups()
    )
    return limits


def _parse_subjects(form: Tag, section_id: str, expected: str) -> tuple[str, ...]:
    section = form.find("div", id=section_id)
    if not isinstance(section, Tag) or section.find("table") is None:
        raise SigaaParseError(f"Seção {section_id} ausente nos detalhes do currículo.")
    codes = []
    for row in section.find_all("tr"):
        cells = row.find_all("td", recursive=False)
        if (
            len(cells) == 1
            and cells[0].get("colspan") == "3"
            and "carga horaria total" in lookup_key(clean_text(cells[0]))
        ):
            continue
        if not cells:
            continue
        match = _SUBJECT_RE.fullmatch(clean_text(cells[0]))
        kind = lookup_key(clean_text(cells[1])) if len(cells) > 1 else ""
        if (
            len(cells) != 3
            or not match
            or kind not in {"obrigatoria", "optativa", "complementar"}
        ):
            raise SigaaParseError(
                f"Componente inválido em {section_id}: {clean_text(row)}"
            )
        if kind == expected:
            codes.append(match[1])
    return tuple(dict.fromkeys(codes))
