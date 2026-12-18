from datetime import date, time, timedelta
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sigaa_client import CurriculumWorkload, Grade

from api.db.enums import LessonStatus
from api.modules.classrooms.lessons import Lesson, hours
from api.modules.classrooms.service import Student
from api.modules.me.projection import Workload
from api.modules.me.subjects_repository import ProjectionCurriculum
from api.modules.recommendations.ranking import Component
from api.modules.wrapped.summary import Course, Wrapped, YearClassroom, build_wrapped
from api.schemas import ProfessorRef, UserSubject

TODAY = date(2026, 12, 3)
REGISTRATION = "202600001"


def classroom_id(name: str) -> UUID:
    return uuid5(NAMESPACE_URL, name)


def classroom(
    name: str,
    *,
    semester: str = "2026.2",
    hours: int = 60,
    grade: Grade | None = None,
    current: bool = False,
    schedule: str | None = None,
    professors: tuple[ProfessorRef, ...] = (),
    lessons: tuple[Lesson, ...] = (),
    students: tuple[Student, ...] = (),
) -> YearClassroom:
    code = f"{name.upper()}1"
    return YearClassroom(
        id=classroom_id(name),
        semester=semester,
        subject=UserSubject(
            code=code,
            name=f"DISCIPLINA {code}",
            hours=hours,
        ),
        professors=professors,
        grade=grade,
        current=current,
        schedule=schedule,
        lessons=lessons,
        students=students,
    )


def lesson(
    occurred_on: str,
    status: LessonStatus,
    start: time | None = time(10),
    end: time | None = time(11, 50),
    *,
    marked: bool = False,
) -> Lesson:
    """Aula de duas horas-aula por padrão; a falta vale todas, como o SIGAA conta."""
    return Lesson(
        id=uuid4(),
        occurred_on=date.fromisoformat(occurred_on),
        start_time=start,
        end_time=end,
        status=status,
        absences=hours(start, end) if status is LessonStatus.FALTA else 0,
        marked=marked,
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


def student(registration: str) -> Student:
    return Student(registration, f"ALUNO {registration}", None)


def professor(name: str, siape: str | None) -> ProfessorRef:
    return ProfessorRef(siape=siape, name=name, photo=None, email=None)


def wrapped(
    *classrooms: YearClassroom,
    entry_semester: str | None = None,
    workload: CurriculumWorkload | None = None,
    matriz: dict[str, str] | None = None,
    integralization: float | None = None,
    shared_classrooms: dict[str, int] | None = None,
) -> Wrapped:
    course = None
    if workload:
        if matriz is None:
            matriz = {item.subject.code: "required" for item in classrooms}
        components = {
            code: Component(subject_code=code, kind=kind, period=1)
            for code, kind in matriz.items()
        }
        totals = Workload(
            **workload.model_dump(), mandatory=None, optional=None, complementary=None
        )
        approvals = {
            item.subject.code: item.subject.hours
            for item in classrooms
            if item.grade
            and item.grade.approved
            and item.semester in ("2026.1", "2026.2")
        }
        course = Course(
            totals, ProjectionCurriculum(components, {}), {}, None, approvals
        )
    return build_wrapped(
        2026,
        TODAY,
        REGISTRATION,
        classrooms,
        entry_semester=entry_semester,
        course=course,
        integralization=integralization,
        shared_classrooms=shared_classrooms,
    )
