"""A retrospectiva do ano: regras puras sobre as turmas, aulas, colegas e posts."""

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, time
from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel
from sigaa_client import ClassroomPost, CurriculumWorkload, Grade, PostType

from api.db.enums import LessonStatus
from api.modules.classrooms.lessons import Lesson, lesson_length
from api.modules.classrooms.service import ClassroomMember
from api.schemas import ProfessorRef, UnitRef, UserSubject

# Segunda a sábado, pela numeração ISO.
SCHOOL_DAYS = range(1, 7)
SATURDAY = 6
MORNING_BEFORE = time(8, 30)
NIGHT_FROM = time(18)
LEAST_LOVED_LIMIT = 3
PROFESSORS_LIMIT = 3
CLASSMATES_LIMIT = 5
# Módulo livre não integraliza, como na previsão do perfil.
INTEGRALIZING_KINDS = ("mandatory", "optional")


class Persona(StrEnum):
    QUASE_LA = "quase_la"
    MAJESTADE_SS = "majestade_ss"
    FOGUETE = "foguete"
    INABALAVEL = "inabalavel"
    SABADO = "sabado"
    MATINAL = "matinal"
    NOTURNA = "noturna"
    ESTRATEGISTA = "estrategista"
    MARATONA = "maratona"
    SOCIAL = "social"
    CONSTANTE = "constante"


@dataclass(frozen=True)
class YearClassroom:
    """Uma turma do ano com o que o Wrapped lê dela."""

    id: UUID
    semester: str
    subject: UserSubject
    professors: Sequence[ProfessorRef] = ()
    grade: Grade | None = None
    # Tipo na matriz do aluno e se a turma ainda está em curso.
    kind: Literal["mandatory", "optional", "free"] | None = None
    current: bool = False
    lessons: Sequence[Lesson] = ()
    students: Sequence[ClassroomMember] = ()
    posts: Sequence[ClassroomPost] = ()


class UnitCount(BaseModel):
    unit: UnitRef
    count: int


class SubjectsSummary(BaseModel):
    count: int
    hours: int
    semesters: list[str]
    units: list[UnitCount]


class WeekdayAttendance(BaseModel):
    # 1 é segunda e 6 é sábado; presenças e faltas em horas-aula.
    weekday: int
    presences: int
    absences: int


class AttendanceSummary(BaseModel):
    # Aulas com chamada.
    lessons: int
    # Em horas-aula, como o SIGAA conta.
    presences: int
    absences: int
    cancelled: int
    # Horas de relógio em sala.
    hours: int
    percentage: int
    # Aulas assistidas cedo e à noite, e a maior sequência de aulas sem falta.
    morning: int
    night: int
    longest_streak: int
    weekdays: list[WeekdayAttendance]
    toughest_weekday: int | None


class SubjectAttendance(BaseModel):
    classroom_id: UUID
    code: str
    name: str
    # Em horas-aula.
    presences: int
    absences: int
    absence_rate: float


class Person(BaseModel):
    key: str
    name: str
    photo: str | None
    classrooms: int
    # Horas-aula com presença nas turmas em comum.
    hours: int
    subjects: list[str]


class ClassmatesSummary(BaseModel):
    total: int
    top: list[Person]


class SubjectCount(BaseModel):
    name: str
    count: int


class PostsSummary(BaseModel):
    materials: int
    news: int
    assessments: int
    chattiest: SubjectCount | None


class GradeCount(BaseModel):
    grade: Grade
    count: int


class GradesSummary(BaseModel):
    counts: list[GradeCount]
    total: int
    best: list[str]
    # Turmas do ano ainda sem menção lançada.
    pending: int


class CourseProgress(BaseModel):
    """Integralização antes e depois do ano, com as matérias em curso previstas."""

    start: float
    end: float
    hours: int
    # Inclui matérias em curso, ainda fora do histórico.
    projected: bool


class Wrapped(BaseModel):
    year: int
    # Ano do aluno na UnB contando o de ingresso; nulo sem semestre de ingresso.
    campus_year: int | None
    subjects: SubjectsSummary
    attendance: AttendanceSummary | None
    least_loved: list[SubjectAttendance]
    most_loved: SubjectAttendance | None
    professors: list[Person]
    classmates: ClassmatesSummary | None
    posts: PostsSummary | None
    grades: GradesSummary | None
    course_progress: CourseProgress | None
    persona: Persona


def build_wrapped(
    year: int,
    today: date,
    registration: str,
    classrooms: Sequence[YearClassroom],
    *,
    max_workload: int | None = None,
    entry_semester: str | None = None,
    workload: CurriculumWorkload | None = None,
    integralization: float | None = None,
    shared_classrooms: Mapping[str, int] | None = None,
) -> Wrapped:
    """Junta as turmas do ano numa retrospectiva; só contam as aulas até `today`."""
    own = [item for item in classrooms if item.semester.startswith(f"{year}.")]
    lessons = {item.id: _past(item.lessons, today) for item in own}
    per_subject = [
        _subject_attendance(item, lessons[item.id]) for item in own if item.lessons
    ]
    presences = {subject.classroom_id: subject.presences for subject in per_subject}

    subjects = _subjects(own)
    attendance = _attendance([lesson for item in own for lesson in lessons[item.id]])
    classmates = _classmates(own, registration, presences, shared_classrooms or {})
    grades = _grades(own)
    progress = _course_progress(own, workload, integralization)
    return Wrapped(
        year=year,
        campus_year=_campus_year(year, entry_semester),
        subjects=subjects,
        attendance=attendance,
        least_loved=sorted(
            (subject for subject in per_subject if subject.absences),
            key=lambda subject: (-subject.absence_rate, -subject.absences),
        )[:LEAST_LOVED_LIMIT],
        most_loved=min(
            (subject for subject in per_subject if subject.presences),
            key=lambda subject: (subject.absence_rate, -subject.presences),
            default=None,
        ),
        professors=sorted(
            _rank(
                (
                    (
                        item,
                        professor.siape or professor.name,
                        professor.name,
                        professor.photo,
                    )
                    for item in own
                    for professor in item.professors
                ),
                presences,
            ),
            key=lambda person: (-person.classrooms, -person.hours, person.name),
        )[:PROFESSORS_LIMIT],
        classmates=classmates,
        posts=_posts(own),
        grades=grades,
        course_progress=progress,
        persona=_persona(
            attendance,
            grades=grades,
            progress=progress,
            saturdays=sum(
                1
                for item in own
                for lesson in lessons[item.id]
                if _registered(lesson)
                and _presence(lesson)
                and lesson.occurred_on.isoweekday() == SATURDAY
            ),
            classmates=classmates.total if classmates else 0,
            hours=subjects.hours,
            max_workload=max_workload,
        ),
    )


def _campus_year(year: int, entry_semester: str | None) -> int | None:
    if entry_semester is None:
        return None
    campus_year = year - int(entry_semester[:4]) + 1
    return campus_year if campus_year >= 1 else None


def _past(lessons: Iterable[Lesson], today: date) -> list[Lesson]:
    return [lesson for lesson in lessons if lesson.occurred_on <= today]


def _subjects(classrooms: Sequence[YearClassroom]) -> SubjectsSummary:
    units: Counter[UnitRef] = Counter(
        item.subject.unit for item in classrooms if item.subject.unit is not None
    )
    return SubjectsSummary(
        count=len({item.subject.code for item in classrooms}),
        hours=sum(item.subject.hours or 0 for item in classrooms),
        semesters=sorted({item.semester for item in classrooms}),
        units=[
            UnitCount(unit=unit, count=count)
            for unit, count in sorted(
                units.items(), key=lambda pair: (-pair[1], pair[0].code or pair[0].name)
            )
        ],
    )


def _subject_attendance(
    item: YearClassroom, lessons: Sequence[Lesson]
) -> SubjectAttendance:
    presences = sum(_presence(lesson) for lesson in lessons)
    absences = sum(_absence(lesson) for lesson in lessons)
    total = presences + absences
    return SubjectAttendance(
        classroom_id=item.id,
        code=item.subject.code,
        name=item.subject.name,
        presences=presences,
        absences=absences,
        absence_rate=absences / total if total else 0,
    )


def _presence(lesson: Lesson) -> int:
    """Horas-aula presentes, como a tela de frequência conta."""
    if lesson.status is not LessonStatus.PRESENTE:
        return 0
    return lesson_length(lesson) - lesson.absences


def _absence(lesson: Lesson) -> int:
    return lesson.absences if _registered(lesson) else 0


def _registered(lesson: Lesson) -> bool:
    return lesson.status in (LessonStatus.PRESENTE, LessonStatus.FALTA)


def _attendance(lessons: Sequence[Lesson]) -> AttendanceSummary | None:
    """Presenças e faltas em horas-aula; aulas, sequência e horários em aulas."""
    registered = [lesson for lesson in lessons if _registered(lesson)]
    if not registered:
        return None
    attended = [lesson for lesson in registered if _presence(lesson)]
    presences = sum(_presence(lesson) for lesson in registered)
    absences = sum(_absence(lesson) for lesson in registered)

    weekdays = [
        WeekdayAttendance(
            weekday=weekday,
            presences=sum(
                _presence(lesson)
                for lesson in registered
                if lesson.occurred_on.isoweekday() == weekday
            ),
            absences=sum(
                _absence(lesson)
                for lesson in registered
                if lesson.occurred_on.isoweekday() == weekday
            ),
        )
        for weekday in SCHOOL_DAYS
    ]
    toughest = max(
        (day for day in weekdays if day.absences),
        key=lambda day: (day.absences, day.absences / (day.absences + day.presences)),
        default=None,
    )
    minutes = sum(
        _minutes(lesson.end_time) - _minutes(lesson.start_time)
        for lesson in attended
        if lesson.start_time and lesson.end_time
    )
    return AttendanceSummary(
        lessons=len(registered),
        presences=presences,
        absences=absences,
        cancelled=sum(lesson.status is LessonStatus.CANCELADA for lesson in lessons),
        hours=round(minutes / 60),
        percentage=round(100 * presences / (presences + absences)),
        morning=sum(
            lesson.start_time is not None and lesson.start_time < MORNING_BEFORE
            for lesson in attended
        ),
        night=sum(
            lesson.start_time is not None and lesson.start_time >= NIGHT_FROM
            for lesson in attended
        ),
        longest_streak=_longest_streak(registered),
        weekdays=weekdays,
        toughest_weekday=toughest.weekday if toughest else None,
    )


def _minutes(moment: time) -> int:
    return moment.hour * 60 + moment.minute


def _longest_streak(lessons: Sequence[Lesson]) -> int:
    best = current = 0
    for lesson in sorted(
        lessons,
        key=lambda lesson: (lesson.occurred_on, lesson.start_time or time.min),
    ):
        current = current + 1 if lesson.status is LessonStatus.PRESENTE else 0
        best = max(best, current)
    return best


def _rank(
    entries: Iterable[tuple[YearClassroom, str, str, str | None]],
    presences: dict[UUID, int],
) -> list[Person]:
    """Cada pessoa com as turmas do ano em comum e as aulas assistidas juntas."""
    people: dict[str, Person] = {}
    for item, key, name, photo in entries:
        person = people.setdefault(
            key,
            Person(key=key, name=name, photo=None, classrooms=0, hours=0, subjects=[]),
        )
        person.photo = person.photo or photo
        person.classrooms += 1
        person.hours += presences.get(item.id, 0)
        if item.subject.name not in person.subjects:
            person.subjects.append(item.subject.name)
    return list(people.values())


def _classmates(
    classrooms: Sequence[YearClassroom],
    registration: str,
    presences: dict[UUID, int],
    shared: Mapping[str, int],
) -> ClassmatesSummary | None:
    """Colegas pelas turmas em comum no ano; empate, pelas de todos os anos."""
    people = _rank(
        (
            (item, student.registration, student.name, student.photo)
            for item in classrooms
            for student in item.students
            if student.registration != registration
        ),
        presences,
    )
    if not people:
        return None
    ranked = sorted(
        people,
        key=lambda person: (
            -person.classrooms,
            -shared.get(person.key, person.classrooms),
            person.name,
        ),
    )
    return ClassmatesSummary(total=len(ranked), top=ranked[:CLASSMATES_LIMIT])


def _posts(classrooms: Sequence[YearClassroom]) -> PostsSummary | None:
    posts = [post for item in classrooms for post in item.posts]
    if not posts:
        return None
    types = Counter(post.type for post in posts)
    news = [
        SubjectCount(
            name=item.subject.name,
            count=sum(post.type is PostType.NEWS for post in item.posts),
        )
        for item in classrooms
    ]
    return PostsSummary(
        materials=types[PostType.MATERIAL],
        news=types[PostType.NEWS],
        assessments=types[PostType.ASSESSMENT],
        chattiest=max(
            (item for item in news if item.count),
            key=lambda item: item.count,
            default=None,
        ),
    )


def _grades(classrooms: Sequence[YearClassroom]) -> GradesSummary | None:
    graded = [item for item in classrooms if item.grade is not None]
    if not graded:
        return None
    counts = Counter(item.grade for item in graded)
    ordered = [
        GradeCount(grade=grade, count=counts[grade]) for grade in Grade if counts[grade]
    ]
    top = ordered[0].grade
    return GradesSummary(
        counts=ordered,
        total=len(graded),
        best=[item.subject.name for item in graded if item.grade is top],
        pending=len(classrooms) - len(graded),
    )


def _course_progress(
    classrooms: Sequence[YearClassroom],
    workload: CurriculumWorkload | None,
    integralization: float | None,
) -> CourseProgress | None:
    """Aprovadas de semestres encerrados já estão no histórico; as em curso entram na previsão."""
    if workload is None or not workload.total or integralization is None:
        return None
    if not 0 < integralization < 100:
        return None
    pending = {
        "mandatory": workload.pending_mandatory,
        "optional": workload.pending_optional,
    }
    official = dict.fromkeys(INTEGRALIZING_KINDS, 0)
    ongoing = dict.fromkeys(INTEGRALIZING_KINDS, 0)
    seen: set[str] = set()
    for item in classrooms:
        hours, code = item.subject.hours, item.subject.code
        if item.kind not in INTEGRALIZING_KINDS or not hours or code in seen:
            continue
        approved = item.grade is not None and item.grade.approved
        if item.current and (item.grade is None or approved):
            ongoing[item.kind] += hours
        elif approved:
            official[item.kind] += hours
        else:
            continue
        seen.add(code)

    forecast = sum(min(ongoing[kind], pending[kind]) for kind in INTEGRALIZING_KINDS)
    concluded = sum(official.values())
    if not concluded + forecast:
        return None
    completed = workload.total - (
        workload.pending_mandatory
        + workload.pending_optional
        + workload.pending_complementary
    )
    return CourseProgress(
        start=round(max(0, completed - concluded) * 100 / workload.total, 1),
        end=round(min(workload.total, completed + forecast) * 100 / workload.total, 1),
        hours=concluded + forecast,
        projected=forecast > 0,
    )


def _persona(
    attendance: AttendanceSummary | None,
    *,
    grades: GradesSummary | None,
    progress: CourseProgress | None,
    saturdays: int,
    classmates: int,
    hours: int,
    max_workload: int | None,
) -> Persona:
    lessons = attendance.lessons if attendance else 0
    morning = attendance.morning if attendance else 0
    night = attendance.night if attendance else 0
    # Carga máxima por período, somada nos dois semestres do ano.
    marathon = bool(max_workload) and hours >= 0.8 * max_workload * 2
    ss = (
        next((item.count for item in grades.counts if item.grade is Grade.SS), 0)
        if grades
        else 0
    )
    # A primeira regra que bater vence: as mais raras vêm antes.
    rules = [
        (Persona.QUASE_LA, progress is not None and progress.end >= 90),
        (
            Persona.MAJESTADE_SS,
            grades is not None and grades.total >= 4 and ss / grades.total > 0.6,
        ),
        (Persona.FOGUETE, progress is not None and progress.end - progress.start >= 20),
        (
            Persona.INABALAVEL,
            attendance is not None
            and attendance.lessons >= 20
            and attendance.percentage >= 95,
        ),
        # aulas de sábado, não horas-aula
        (Persona.SABADO, saturdays >= 4),
        (Persona.MATINAL, lessons >= 10 and morning / lessons >= 0.3),
        (Persona.NOTURNA, lessons >= 10 and night / lessons >= 0.3),
        (
            Persona.ESTRATEGISTA,
            attendance is not None and attendance.percentage <= 80,
        ),
        (Persona.MARATONA, marathon),
        (Persona.SOCIAL, classmates >= 400),
    ]
    return next((persona for persona, matches in rules if matches), Persona.CONSTANTE)
