import re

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
_CURRICULUM_RE = re.compile(r"Currículo\s*:\s*(\S+)\s+-\s+(\d{4}\.\d)", re.IGNORECASE)
_GRADE_COLUMN_RE = re.compile(r"\bMenção(?=\s+Situação\b)", re.IGNORECASE)
_ROW_RE = re.compile(
    r"^(?:\d{4}\.\d\s+|-+\s+)?(?:[*#@&%+]+\s*)?(?P<code>[A-Z]{2,}[0-9]+)\s+.*\s+(?P<status>CUMP|DISP)$"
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
        raise SigaaParseError("Currículo ausente no histórico acadêmico.")
    completed: dict[str, TranscriptComponent] = {}
    in_coursework = False
    grade_column = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith(_COURSEWORK):
            in_coursework = True
        elif _END_OF_COURSEWORK_RE.match(line):
            in_coursework = False
        elif in_coursework and (header := _GRADE_COLUMN_RE.search(raw_line)):
            grade_column = header.start()
        elif in_coursework and line.endswith((" CUMP", " DISP")):
            row = _ROW_RE.match(line)
            if not row:
                raise SigaaParseError("Componente inválido no histórico acadêmico.")
            body = raw_line.rsplit(maxsplit=1)[0]
            value = (
                body[grade_column:].strip()
                if grade_column is not None
                else body.rsplit(maxsplit=1)[-1]
            )
            try:
                grade = Grade(value) if value.strip("-") else None
            except ValueError as error:
                raise SigaaParseError(
                    "Menção inválida no histórico acadêmico."
                ) from error
            item = TranscriptComponent(
                code=row["code"], status=TranscriptStatus(row["status"]), grade=grade
            )
            if completed.setdefault(item.code, item) != item:
                raise SigaaParseError("Componente ambíguo no histórico acadêmico.")
    return Transcript(
        curriculum_code=curriculum[1],
        valid_from=curriculum[2],
        components=tuple(completed.values()),
    )
