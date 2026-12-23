from time import perf_counter

from fastapi import HTTPException, status
from sigaa_client import (
    AuthenticationFailed,
    EnrollmentClassroomNotFound,
    EnrollmentNotFound,
    EnrollmentRejected,
    EnrollmentRejectionReason,
    EnrollmentUnavailable,
    VacationEnrollmentClassroom,
    VacationEnrollmentReceipt,
)
from sqlalchemy.ext.asyncio import AsyncSession

from api.academic_calendar import vacation_receipt_semester
from api.db.main import Database
from api.errors import ENROLLMENT_REJECTION_MESSAGES
from api.logger import event, log_parse_error, log_result
from api.modules.me.repository import UserRepository
from api.sigaa import SigaaConnection
from api.sync.engine import ORIGIN_ERRORS


def _require_first_party(connection: SigaaConnection) -> None:
    if connection.access.delegated:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operações de matrícula não são permitidas via OAuth.",
        )


def _partial_error_message(error: Exception) -> str:
    if isinstance(error, EnrollmentRejected):
        return ENROLLMENT_REJECTION_MESSAGES.get(
            error.reason,
            ENROLLMENT_REJECTION_MESSAGES[EnrollmentRejectionReason.UNKNOWN],
        )
    if isinstance(error, EnrollmentClassroomNotFound):
        return "Turma não encontrada na oferta de matrícula."
    if isinstance(error, EnrollmentUnavailable):
        return "Operação de matrícula indisponível no SIGAA."
    return "O SIGAA não confirmou a próxima operação."


async def _invalidate_classrooms(db: Database, registration: str) -> None:
    async def clear(session: AsyncSession) -> None:
        user = await UserRepository(session).get_by_registration(
            registration, for_update=True
        )
        if user is not None:
            user.classrooms_synced_at = None

    await db.write(clear)


async def submit_vacation_enrollment(
    connection: SigaaConnection,
    db: Database,
    *,
    classrooms: list[tuple[str, str, str]],
    removed: list[tuple[str, str, str]],
    accept_terms: bool,
) -> tuple[int, str | None]:
    """Recebe confirmações individuais antes que uma eventual falha interrompa o lote."""
    _require_first_party(connection)
    user = await db.read(
        lambda session: UserRepository(session).get_by_registration(
            connection.registration
        )
    )
    if user is not None and user.status and user.status != "active":
        raise HTTPException(
            422,
            "A matrícula pelo Followw está disponível apenas para discentes ativos.",
        )

    client = await connection.client()
    confirmed = 0
    started = perf_counter()
    try:
        async for count in client.vacation_enrollments.change_vacation_enrollment(
            removed,
            classrooms,
            connection.credentials.password.get_secret_value(),
            accept_terms=accept_terms,
        ):
            event(
                "enrollment.step.completed",
                task="remove" if count <= len(removed) else "request",
                step_count=count,
                duration_ms=round((perf_counter() - started) * 1000, 2),
            )
            confirmed = count
            started = perf_counter()
    except AuthenticationFailed:
        if confirmed:
            await _invalidate_classrooms(db, connection.registration)
        raise
    except ORIGIN_ERRORS as error:
        if not confirmed:
            raise
        await _invalidate_classrooms(db, connection.registration)
        if not isinstance(error, EnrollmentRejected):
            log_parse_error(error)
        log_result(
            error_type=type(error).__name__,
            step_count=confirmed,
            reason=error.reason.value
            if isinstance(error, EnrollmentRejected)
            else "partial_enrollment",
        )
        return confirmed, _partial_error_message(error)
    if confirmed:
        await _invalidate_classrooms(db, connection.registration)
    return confirmed, None


async def vacation_receipt(connection: SigaaConnection) -> VacationEnrollmentReceipt:
    _require_first_party(connection)
    client = await connection.client()
    try:
        return await client.vacation_enrollments.get_vacation_enrollment_receipt()
    except EnrollmentNotFound:
        if semester := vacation_receipt_semester():
            return VacationEnrollmentReceipt(semester=semester)
        raise


async def restricted_vacation_classrooms(
    connection: SigaaConnection,
) -> list[VacationEnrollmentClassroom]:
    """Turmas de férias que o SIGAA não deixa este aluno solicitar."""
    _require_first_party(connection)
    client = await connection.client()
    offer = await client.vacation_enrollments.list_vacation_classrooms()
    return [item for item in offer.classrooms if item.restriction]


async def _current_registration(db: Database, connection: SigaaConnection) -> str:
    """Matrícula atual do discente no SIGAA (quem trocou de curso loga com a antiga)."""
    user = await db.read(
        lambda session: UserRepository(session).get_by_registration(
            connection.registration
        )
    )
    if user is not None and user.registration:
        return user.registration
    return connection.registration


async def enrollment_receipt_html(connection: SigaaConnection, db: Database) -> str:
    """Comprovante emitido pelo SIGAA (férias ou regular), pronto para impressão."""
    _require_first_party(connection)
    registration = await _current_registration(db, connection)
    client = await connection.client()
    if vacation_receipt_semester():
        return await client.vacation_enrollments.get_vacation_enrollment_receipt_html(
            registration
        )
    return await client.enrollments.get_enrollment_receipt_html(registration)
