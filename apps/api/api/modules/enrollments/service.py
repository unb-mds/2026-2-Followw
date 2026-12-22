from fastapi import HTTPException, status
from sigaa_client import (
    EnrollmentClassroomNotFound,
    EnrollmentUnavailable,
    SummerEnrollmentClassroom,
)

from api.modules.enrollments.receipt import build_enrollment_receipt_pdf
from api.sigaa import SigaaConnection

_SUMMER_SEMESTER_SUFFIX = ".4"


def _classroom_key(code: str, number: str, semester: str) -> tuple[str, str, str]:
    normalized = number.strip().lstrip("0") or "0"
    return code.upper(), normalized, semester


def _resolve_summer_id(
    index: dict[tuple[str, str, str], SummerEnrollmentClassroom],
    code: str,
    number: str,
    semester: str,
) -> int:
    classroom = index.get(_classroom_key(code, number, semester))
    if classroom is None:
        raise EnrollmentClassroomNotFound(
            f"Turma {code} ({number}) de {semester} não encontrada na oferta de férias."
        )
    return classroom.sigaa_id


def _require_first_party(connection: SigaaConnection) -> None:
    if connection.access.delegated:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operações de matrícula não são permitidas via OAuth.",
        )


async def submit_summer_enrollment(
    connection: SigaaConnection,
    *,
    classrooms: list[tuple[str, str, str]],
    removed: list[tuple[str, str, str]],
    accept_terms: bool,
) -> None:
    """Aplica remoções e solicitações de matrícula de férias diretamente no SIGAA."""
    _require_first_party(connection)
    all_items = [*removed, *classrooms]
    if any(
        not semester.endswith(_SUMMER_SEMESTER_SUFFIX) for _, _, semester in all_items
    ):
        raise EnrollmentUnavailable(
            "A solicitação de matrícula pelo Followw está disponível apenas para turmas de férias."
        )

    client = await connection.client()
    offer = await client.enrollments.list_summer_classrooms()
    index = {
        _classroom_key(item.subject_code, item.number, item.semester): item
        for item in offer.classrooms
    }

    remove_ids = [
        _resolve_summer_id(index, code, number, semester)
        for code, number, semester in removed
    ]
    request_ids = [
        _resolve_summer_id(index, code, number, semester)
        for code, number, semester in classrooms
    ]

    for sigaa_id in remove_ids:
        await client.enrollments.remove_summer_enrollment(sigaa_id)

    password = connection.credentials.password.get_secret_value()
    for sigaa_id in request_ids:
        await client.enrollments.request_summer_enrollment(
            sigaa_id, password, accept_terms=accept_terms
        )


async def download_enrollment_receipt_pdf(connection: SigaaConnection) -> bytes:
    """Obtém o comprovante real de matrícula (férias ou regular) e gera o PDF."""
    _require_first_party(connection)
    client = await connection.client()
    try:
        receipt = await client.enrollments.get_summer_enrollment_receipt()
    except EnrollmentUnavailable:
        receipt = await client.enrollments.get_enrollment_receipt()
    return build_enrollment_receipt_pdf(receipt)
