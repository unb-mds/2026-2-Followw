from datetime import date, time, timedelta
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sigaa_client import ClassroomPost, CurriculumWorkload, Grade, PostType

from api.db.enums import LessonStatus
from api.modules.classrooms.lessons import Lesson, hours
from api.modules.classrooms.service import ClassroomMember
from api.modules.wrapped.summary import Wrapped, YearClassroom, build_wrapped
from api.schemas import ProfessorRef, UnitRef, UserSubject

TODAY = date(2026, 12, 3)
REGISTRATION = "202600001"
UNITS = {"FCTE": 673, "IE": 1, "IF": 2, "IQ": 3}


def classroom_id(name: str) -> UUID:
    return uuid5(NAMESPACE_URL, name)


def classroom(
    name: str,
    *,
    semester: str = "2026.2",
    hours: int = 60,
    unit: str = "FCTE",
    grade: Grade | None = None,
    kind: str | None = None,
    current: bool = False,
    professors: tuple[ProfessorRef, ...] = (),
    lessons: tuple[Lesson, ...] = (),
    students: tuple[ClassroomMember, ...] = (),
    posts: tuple[ClassroomPost, ...] = (),
) -> YearClassroom:
    code = f"{name.upper()}1"
    return YearClassroom(
        id=classroom_id(name),
        semester=semester,
        subject=UserSubject(
            code=code,
            name=f"DISCIPLINA {code}",
            hours=hours,
            unit=UnitRef(id=UNITS.get(unit, 99), code=unit, name=unit),
        ),
        professors=professors,
        grade=grade,
        kind=kind,
        current=current,
        lessons=lessons,
        students=students,
        posts=posts,
    )


def lesson(
    occurred_on: str,
    status: LessonStatus,
    start: time | None = time(10),
    end: time | None = time(11, 50),
) -> Lesson:
    """Aula de duas horas-aula por padrão; a falta vale todas, como o SIGAA conta."""
    return Lesson(
        id=uuid4(),
        occurred_on=date.fromisoformat(occurred_on),
        start_time=start,
        end_time=end,
        status=status,
        absences=hours(start, end) if status is LessonStatus.FALTA else 0,
    )


def presences(
    count: int, start: str = "2026-03-02", at: time = time(10)
) -> tuple[Lesson, ...]:
    """`count` presenças em dias seguidos a partir de `start`."""
    first = date.fromisoformat(start)
    return tuple(
        lesson((first + timedelta(days=day)).isoformat(), LessonStatus.PRESENTE, at)
        for day in range(count)
    )


def student(registration: str) -> ClassroomMember:
    return ClassroomMember(name=f"ALUNO {registration}", registration=registration)


def professor(name: str, siape: str | None) -> ProfessorRef:
    return ProfessorRef(siape=siape, name=name, photo=None, email=None)


def post(kind: PostType, id: str) -> ClassroomPost:
    return ClassroomPost(id=id, type=kind, title=id)


def wrapped(
    *classrooms: YearClassroom,
    max_workload: int | None = None,
    entry_semester: str | None = None,
    workload: CurriculumWorkload | None = None,
    integralization: float | None = None,
    shared_classrooms: dict[str, int] | None = None,
) -> Wrapped:
    return build_wrapped(
        2026,
        TODAY,
        REGISTRATION,
        classrooms,
        max_workload=max_workload,
        entry_semester=entry_semester,
        workload=workload,
        integralization=integralization,
        shared_classrooms=shared_classrooms,
    )
