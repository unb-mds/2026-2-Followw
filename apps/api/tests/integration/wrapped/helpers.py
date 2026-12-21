from datetime import date

from pydantic import SecretStr
from sigaa_client import (
    AttendanceEntry,
    AttendanceStatus,
    Classroom,
    ClassroomAttendance,
    ClassroomFrequency,
    ClassroomMember,
    ClassroomPost,
    ClassroomProgress,
    ClassroomRole,
    Credentials,
    PostType,
    Subject,
)

CREDENCIAIS = Credentials(registration="251000000", password=SecretStr("senha123"))

ATUAL = Classroom(
    id="HASH-ATUAL",
    sigaa_id=1614141,
    number="01",
    semester="2026.2",
    current=True,
    subject=Subject(code="FGA0002", name="ORIENTAÇÃO A OBJETOS", hours=60),
)
# Turmas de semestres passados chegam sem `sigaa_id`.
PASSADA = Classroom(
    id="HASH-PASSADA",
    number="02",
    semester="2026.1",
    subject=Subject(code="FGA0001", name="ALGORITMOS", hours=60),
)
TRANCADA = Classroom(
    id="HASH-TRANCADA",
    number="03",
    semester="2026.1",
    subject=Subject(code="FGA0003", name="CÁLCULO 1", hours=90),
)

FREQUENCIA = ClassroomFrequency(
    progress=ClassroomProgress(taught=2, total=60, percentage=3),
    frequency=ClassroomAttendance(
        entries=(
            AttendanceEntry(
                occurred_on=date(2026, 9, 1), status=AttendanceStatus.PRESENTE
            ),
            AttendanceEntry(
                occurred_on=date(2026, 9, 2), status=AttendanceStatus.FALTA, absences=2
            ),
        ),
        attended=1,
        registered=2,
        registered_percentage=50,
        total=60,
        total_percentage=2,
    ),
)

ANTIGA = Classroom(
    id="HASH-ANTIGA",
    number="04",
    semester="2025.2",
    subject=Subject(code="FGA0004", name="INTRODUÇÃO À ENGENHARIA", hours=30),
)
NUNCA_ABERTA = Classroom(
    id="HASH-NUNCA-ABERTA",
    number="05",
    semester="2025.1",
    subject=Subject(code="FGA0005", name="DESENHO", hours=30),
)

POSTS = [ClassroomPost(id="news:1", type=PostType.NEWS, title="Boas-vindas")]


def aluno(name: str, registration: str) -> ClassroomMember:
    return ClassroomMember(
        name=name, role=ClassroomRole.ALUNO, registration=registration
    )


def participantes(
    front_end_id: str, *, allow_missing_faculty=False
) -> list[ClassroomMember]:
    colegas = [aluno("NOME DISCENTE", "251000000"), aluno("EDUARDO", "1")]
    if front_end_id == "HASH-ATUAL":
        colegas += [aluno("ANA", "2"), aluno("CARLA", "3")]
    if front_end_id in {"HASH-ANTIGA", "HASH-NUNCA-ABERTA"}:
        colegas.append(aluno("CARLA", "3"))
    if front_end_id == "HASH-NUNCA-ABERTA":
        colegas.append(aluno("ANA", "2"))
    return [
        *colegas,
        ClassroomMember(
            name="DOCENTE", role=ClassroomRole.PROFESSOR, email="docente@unb.br"
        ),
    ]


LOGIN = {"registration": "251000000", "password": "senha123"}
