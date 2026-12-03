"""A retrospectiva do ano: regras puras sobre as turmas, aulas, colegas e posts."""

from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, time
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel
from sigaa_client import ClassroomPost, Grade, PostType

from api.db.enums import LessonStatus
from api.modules.classrooms.lessons import Lesson
from api.modules.classrooms.service import ClassroomMember
from api.schemas import ProfessorRef, UnitRef, UserSubject

# Segunda a sábado, pela numeração ISO.
SCHOOL_DAYS = range(1, 7)
MORNING_BEFORE = time(8, 30)
NIGHT_FROM = time(18)
LEAST_LOVED_LIMIT = 3
PROFESSORS_LIMIT = 3
CLASSMATES_LIMIT = 5


class Persona(StrEnum):
    INABALAVEL = "inabalavel"
    MATINAL = "matinal"
    NOTURNA = "noturna"
    ESTRATEGISTA = "estrategista"
    EXPLORADOR = "explorador"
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
    # 1 é segunda e 6 é sábado.
    weekday: int
    presences: int
    absences: int


class AttendanceSummary(BaseModel):
    lessons: int
    presences: int
    absences: int
    cancelled: int
    hours: int
    percentage: int
    morning: int
    night: int
    longest_streak: int
    weekdays: list[WeekdayAttendance]
    toughest_weekday: int | None


class SubjectAttendance(BaseModel):
    classroom_id: UUID
    code: str
    name: str
    presences: int
    absences: int
    absence_rate: float


class Person(BaseModel):
    key: str
    name: str
    photo: str | None
    classrooms: int
    # Aulas com presença nas turmas em comum.
    lessons: int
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


class Wrapped(BaseModel):
    year: int
    subjects: SubjectsSummary
    attendance: AttendanceSummary | None
    least_loved: list[SubjectAttendance]
    most_loved: SubjectAttendance | None
    professors: list[Person]
    classmates: ClassmatesSummary | None
    posts: PostsSummary | None
    grades: GradesSummary | None
    persona: Persona


def build_wrapped(
    year: int,
    today: date,
    registration: str,
    classrooms: Sequence[YearClassroom],
    *,
    max_workload: int | None = None,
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
    classmates = _classmates(own, registration, presences)
    return Wrapped(
        year=year,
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
        professors=_rank(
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
        )[:PROFESSORS_LIMIT],
        classmates=classmates,
        posts=_posts(own),
        grades=_grades(own),
        persona=_persona(
            attendance,
            units=len(subjects.units),
            classmates=classmates.total if classmates else 0,
            hours=subjects.hours,
            max_workload=max_workload,
        ),
    )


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
    presences = sum(lesson.status is LessonStatus.PRESENTE for lesson in lessons)
    absences = sum(lesson.status is LessonStatus.FALTA for lesson in lessons)
    total = presences + absences
    return SubjectAttendance(
        classroom_id=item.id,
        code=item.subject.code,
        name=item.subject.name,
        presences=presences,
        absences=absences,
        absence_rate=absences / total if total else 0,
    )


def _attendance(lessons: Sequence[Lesson]) -> AttendanceSummary | None:
    attended = [lesson for lesson in lessons if lesson.status is LessonStatus.PRESENTE]
    missed = [lesson for lesson in lessons if lesson.status is LessonStatus.FALTA]
    total = len(attended) + len(missed)
    if not total:
        return None

    weekdays = [
        WeekdayAttendance(
            weekday=weekday,
            presences=sum(
                lesson.occurred_on.isoweekday() == weekday for lesson in attended
            ),
            absences=sum(
                lesson.occurred_on.isoweekday() == weekday for lesson in missed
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
        lessons=total,
        presences=len(attended),
        absences=len(missed),
        cancelled=sum(lesson.status is LessonStatus.CANCELADA for lesson in lessons),
        hours=round(minutes / 60),
        percentage=round(100 * len(attended) / total),
        morning=sum(
            lesson.start_time is not None and lesson.start_time < MORNING_BEFORE
            for lesson in attended
        ),
        night=sum(
            lesson.start_time is not None and lesson.start_time >= NIGHT_FROM
            for lesson in attended
        ),
        longest_streak=_longest_streak([*attended, *missed]),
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
    """Pessoas pelo número de turmas em comum, depois pelas aulas assistidas juntas."""
    people: dict[str, Person] = {}
    for item, key, name, photo in entries:
        person = people.setdefault(
            key,
            Person(
                key=key, name=name, photo=None, classrooms=0, lessons=0, subjects=[]
            ),
        )
        person.photo = person.photo or photo
        person.classrooms += 1
        person.lessons += presences.get(item.id, 0)
        if item.subject.name not in person.subjects:
            person.subjects.append(item.subject.name)
    return sorted(
        people.values(),
        key=lambda person: (-person.classrooms, -person.lessons, person.name),
    )


def _classmates(
    classrooms: Sequence[YearClassroom], registration: str, presences: dict[UUID, int]
) -> ClassmatesSummary | None:
    ranked = _rank(
        (
            (item, student.registration, student.name, student.photo)
            for item in classrooms
            for student in item.students
            if student.registration != registration
        ),
        presences,
    )
    if not ranked:
        return None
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
    )


def _persona(
    attendance: AttendanceSummary | None,
    *,
    units: int,
    classmates: int,
    hours: int,
    max_workload: int | None,
) -> Persona:
    presences = attendance.presences if attendance else 0
    morning = attendance.morning if attendance else 0
    night = attendance.night if attendance else 0
    # Carga máxima por período, somada nos dois semestres do ano.
    marathon = bool(max_workload) and hours >= 0.8 * max_workload * 2
    rules = [
        (
            Persona.INABALAVEL,
            attendance is not None
            and attendance.lessons >= 20
            and attendance.percentage >= 95,
        ),
        (Persona.MATINAL, presences >= 10 and morning / presences >= 0.3),
        (Persona.NOTURNA, presences >= 10 and night / presences >= 0.3),
        (
            Persona.ESTRATEGISTA,
            attendance is not None and attendance.percentage < 85,
        ),
        (Persona.EXPLORADOR, units >= 4),
        (Persona.MARATONA, marathon),
        (Persona.SOCIAL, classmates >= 120),
    ]
    return next((persona for persona, matches in rules if matches), Persona.CONSTANTE)
