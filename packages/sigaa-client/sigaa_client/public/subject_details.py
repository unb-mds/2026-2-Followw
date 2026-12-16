import re

from bs4 import BeautifulSoup, Tag

from ..exceptions import SigaaParseError
from ..models import SpecificEquivalence, SubjectDetails
from ..utils.parsing import clean_text, parse_hours

CODE_FIELD = "Código:"
NAME_FIELD = "Nome:"
UNIT_FIELD = "Unidade Responsável:"
PREREQUISITES_FIELD = "Pré-Requisitos:"
COREQUISITES_FIELD = "Co-Requisitos:"
EQUIVALENCES_FIELD = "Equivalências:"
TOTAL_HOURS_LABEL = "Total de Carga Horária do Componente"
SPECIFIC_EQUIVALENCES_CAPTION = "Equivalência(s) Específica(s)"
_SPECIFIC_HEADERS = (
    "Equivalências Específicas",
    "Matriz Curricular",
    "Currículo",
    "Início da Vigência",
    "Fim da Vigência",
)

# `DEPTO CIÊNCIAS DA COMPUTAÇÃO - BRASÍLIA - 11.01.01.15.01`: o fim é o código hierárquico.
_UNIT_RE = re.compile(r"(.+?) - \d+(?:\.\d+)*")


def parse_subject_details(
    soup: BeautifulSoup, code: str, listed_hours: int | None = None
) -> SubjectDetails:
    """Resumo do componente, igual pela busca do catálogo e pela matriz.

    `listed_hours` prevalece quando o resumo traz 0h, nada ou só parte da carga (ex.: estágios).
    """
    table = soup.find("table", class_="visualizacao")
    if not isinstance(table, Tag):
        raise SigaaParseError("Resumo do componente não veio na tela de detalhes.")

    fields = {
        clean_text(header): cell
        for header in table.find_all("th")
        if isinstance(cell := header.find_next_sibling("td"), Tag)
    }
    for label in (
        CODE_FIELD,
        NAME_FIELD,
        PREREQUISITES_FIELD,
        COREQUISITES_FIELD,
        EQUIVALENCES_FIELD,
    ):
        if label not in fields:
            raise SigaaParseError(
                f"Campo `{label}` ausente nos detalhes do componente."
            )

    # O contexto vive na sessão: confere que a tela é do componente pedido.
    found = clean_text(fields[CODE_FIELD])
    if found != code:
        raise SigaaParseError(f"Detalhes de `{found}` onde se esperava `{code}`.")
    name = clean_text(fields[NAME_FIELD])
    if not name:
        raise SigaaParseError(f"Componente `{code}` sem nome nos detalhes.")

    return SubjectDetails(
        code=code,
        name=name,
        hours=max(_total_hours(soup) or 0, listed_hours or 0) or None,
        unit=_unit(fields.get(UNIT_FIELD)),
        prerequisites=_expression(fields[PREREQUISITES_FIELD]),
        corequisites=_expression(fields[COREQUISITES_FIELD]),
        # O resumo traz a expressão ativa; as antigas ficam só no histórico.
        equivalences=_expression(fields[EQUIVALENCES_FIELD]),
        specific_equivalences=_specific_equivalences(soup),
    )


def _specific_equivalences(soup: BeautifulSoup) -> tuple[SpecificEquivalence, ...]:
    table = next(
        (
            parent
            for caption in soup.find_all("caption")
            if clean_text(caption) == SPECIFIC_EQUIVALENCES_CAPTION
            and isinstance(parent := caption.find_parent("table"), Tag)
        ),
        None,
    )
    if table is None:
        return ()

    header_row = next(
        (row for row in table.find_all("tr") if row.find("th") is not None), None
    )
    if header_row is None:
        raise SigaaParseError("Cabeçalho de equivalências específicas ausente.")
    headers = tuple(clean_text(cell) for cell in header_row.find_all("th"))
    if headers != _SPECIFIC_HEADERS:
        raise SigaaParseError(
            f"Colunas inesperadas em `{SPECIFIC_EQUIVALENCES_CAPTION}`: {headers}."
        )

    items: list[SpecificEquivalence] = []
    for row in table.find_all("tr"):
        cells = row.find_all("td")
        if not cells:
            continue
        if len(cells) != len(_SPECIFIC_HEADERS):
            raise SigaaParseError(
                f"Linha malformada em `{SPECIFIC_EQUIVALENCES_CAPTION}`."
            )
        expression = _expression(cells[0])
        if expression is None:
            continue
        matrix = clean_text(cells[1])
        curriculum_code, curriculum_valid_from = _split_curriculum(clean_text(cells[2]))
        if not matrix or not curriculum_code:
            raise SigaaParseError(
                f"Currículo ou matriz ausente em `{SPECIFIC_EQUIVALENCES_CAPTION}`."
            )
        items.append(
            SpecificEquivalence(
                equivalences=expression,
                matrix=matrix,
                curriculum_code=curriculum_code,
                curriculum_valid_from=curriculum_valid_from,
                start_semester=_optional_text(cells[3]),
                end_semester=_optional_text(cells[4]),
            )
        )
    return tuple(items)


def _split_curriculum(text: str) -> tuple[str, str | None]:
    code, _, valid_from = text.partition(" - ")
    return code.strip(), valid_from.strip() or None


def _optional_text(cell: Tag) -> str | None:
    text = clean_text(cell)
    return None if text in ("", "-") else text


def _expression(cell: Tag) -> str | None:
    """`( ( <acronym>CIC0004</acronym> ) )` -> `( ( CIC0004 ) )`; `-` é sem requisito."""
    text = clean_text(cell)
    return None if text in ("", "-") else text


def _unit(cell: Tag | None) -> str | None:
    """O nome da unidade responsável, como em `units.csv`."""
    text = clean_text(cell) if cell is not None else ""
    match = _UNIT_RE.fullmatch(text)
    return match[1] if match else text or None


def _total_hours(soup: BeautifulSoup) -> int | None:
    for cell in soup.find_all("td"):
        if not clean_text(cell).startswith(TOTAL_HOURS_LABEL):
            continue
        value = cell.find_next_sibling("td")
        hours = parse_hours(clean_text(value)) if isinstance(value, Tag) else None
        if hours is not None:
            return hours
    return None
