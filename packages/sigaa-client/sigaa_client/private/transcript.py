import re
from collections.abc import Iterator
from itertools import islice

from ..exceptions import SigaaParseError
from ..models import Grade, Transcript, TranscriptComponent, TranscriptStatus
from ..utils.pdf import extract_text

_REGISTRATION_RE = re.compile(r"Matrícula\s*:\s*(\d+)", re.IGNORECASE)
_COURSEWORK = "Componentes Curriculares Cursados/Cursando"
_END_OF_COURSEWORK_RE = re.compile(
    r"^(?:Legenda\b|Carga Horária\b|Componentes Curriculares Obrigatórios Pendentes\b|"
    r"Equivalências\s*:|Observações\s*:)",
    re.IGNORECASE,
)
# A vigência pode vir na linha seguinte ou faltar após o separador.
_CURRICULUM_RE = re.compile(
    r"Currículo\s*:\s*(\S+)\s+-(?:\s+(\d{4}\.\d)\b|[ \t]*\r?$(?!\s*\d))",
    re.IGNORECASE | re.MULTILINE,
)
_CURRICULUM_LABEL_RE = re.compile(
    r"\b(?:curr[ií]culo|matriz\s+curricular)\b", re.IGNORECASE
)
_ACADEMIC_HEADER_RE = re.compile(
    r"^\s*(?:Dados do Vínculo\b|(?:Curso|Status|Ênfase)\s*:)", re.IGNORECASE
)
_INDICES_RE = re.compile(r"\b(?:Índices Acadêmicos\b|(?:IRA|MP)\s*:)", re.IGNORECASE)
_HEADER_RE = re.compile(r"\b(?:Nota|Menção)\s+(?P<status>Situação)\b", re.IGNORECASE)
_PERIOD = r"^(?:(?P<semester>\d{4}\.\d)\s+|(?:\d{4}\.|-+)\s+)?"
_ENADE_RE = re.compile(_PERIOD + r"ENADE\b")
_STATUSES = frozenset(status.value for status in TranscriptStatus)
_ROW_START = _PERIOD + r"(?:[*#@&%+e§]+\s*)?"
_ROW_START_RE = re.compile(_ROW_START + r"[A-Z]{2,}[0-9]{2,}(?:\s|$)")
_ROW_PREFIX = (
    _ROW_START + r"(?P<code>[A-Z]{2,}[0-9]+)"
    r"(?:\s+.+)?\s+(?P<hours>\d+)\s+(?P<number>\S+)\s+"
    r"(?:-+|(?P<negative>-)?\d+(?:[.,]\d+)?%?)\s+"
)
_ROW_STATUS = r"(?P<status>[A-Z]{2,})$"
_DASH_GRADE_RE = re.compile(_ROW_PREFIX + r"(?P<grade>-+)\s+" + _ROW_STATUS)
_ROW_RE = re.compile(_ROW_PREFIX + r"(?:(?P<grade>\S+)\s+)?" + _ROW_STATUS)


def _curriculum_error(text: str) -> SigaaParseError:
    lines = text.partition(_COURSEWORK)[0].splitlines()
    context = None
    for number, line in enumerate(lines, 1):
        if label := _CURRICULUM_LABEL_RE.search(line):
            field = line[label.start() :].rstrip()
            if number < len(lines) and field.endswith((":", "-", "–", "—")):
                field += "\n" + lines[number]
            return SigaaParseError(
                "Currículo fora do formato no histórico acadêmico.",
                pdf_context=(number, field),
            )
        if context is None and _ACADEMIC_HEADER_RE.match(line):
            # A coluna de índices pode vir na mesma linha dos dados do vínculo.
            rows = (
                _INDICES_RE.split(row, maxsplit=1)[0] for row in lines[number - 1 :]
            )
            header = (" ".join(row.split()) for row in rows if row.strip())
            context = (number, "\n".join(islice(header, 6)))
    return SigaaParseError(
        "Currículo ausente no histórico acadêmico.", pdf_context=context
    )


def parse_transcript(pdf: bytes, registration: str) -> Transcript:
    text = extract_text(pdf, layout=True)
    found = _REGISTRATION_RE.search(text)
    if found is None or _COURSEWORK not in text:
        raise SigaaParseError(
            "Matrícula ou componentes cursados ausentes no histórico acadêmico."
        )
    if found[1] != registration:
        raise SigaaParseError("Matrícula do histórico acadêmico não confere.")

    curriculum = _CURRICULUM_RE.search(text)
    if not curriculum:
        raise _curriculum_error(text)
    components: list[TranscriptComponent] = []
    for number, raw, grade_width in _coursework(text):
        line = raw.strip()
        tokens = line.split()
        if not tokens or _ENADE_RE.match(line):
            continue
        if tokens[-1] not in _STATUSES and not _ROW_START_RE.match(line):
            continue
        # Se a coluna da menção está vazia, o traço anterior é da frequência.
        row = _DASH_GRADE_RE.fullmatch(line)
        if not row or row.start("status") - row.start("grade") > grade_width:
            row = _ROW_RE.fullmatch(line)
        if not row or (
            row["negative"]
            and row["status"] not in {"REP", "REPF", "REPMF"}
            and row["grade"] != "SR"
        ):
            raise SigaaParseError(
                "Componente inválido no histórico acadêmico.", pdf_context=(number, raw)
            )
        value = row["grade"] or ""
        try:
            grade = Grade(value) if value.strip("-") else None
        except ValueError:
            raise SigaaParseError(
                "Menção inválida no histórico acadêmico.", pdf_context=(number, raw)
            ) from None
        try:
            status = TranscriptStatus(row["status"])
        except ValueError:
            raise SigaaParseError(
                "Situação inválida no histórico acadêmico.", pdf_context=(number, raw)
            ) from None
        components.append(
            TranscriptComponent(
                code=row["code"],
                hours=int(row["hours"]),
                status=status,
                grade=grade,
                semester=row["semester"],
                classroom_number=row["number"] if row["number"].strip("-") else None,
            )
        )
    return Transcript(
        curriculum_code=curriculum[1],
        valid_from=curriculum[2],
        components=tuple(components),
    )


def _coursework(text: str) -> Iterator[tuple[int, str, int]]:
    # Cada página pode mudar a largura das colunas. Leia os campos pelo fim da linha.
    in_table = False
    grade_width = 0
    context = None
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if line.startswith(_COURSEWORK):
            if in_table and not grade_width:
                break
            in_table = True
            grade_width = 0
            context = None
        elif in_table and _END_OF_COURSEWORK_RE.match(line):
            if grade_width:
                return
            break
        elif in_table and line:
            if header := _HEADER_RE.search(line):
                grade_width = header.start("status") - header.start()
            elif grade_width:
                yield number, raw, grade_width
            if grade_width or context is None:
                context = (number, raw)
    raise SigaaParseError(
        "Tabela de componentes incompleta no histórico acadêmico.", pdf_context=context
    )
