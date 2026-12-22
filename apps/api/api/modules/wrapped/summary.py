"""A retrospectiva do ano: regras puras sobre as turmas, aulas e colegas."""

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, time
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel
from sigaa_client import Grade

from api import academic_calendar
from api.db.enums import LessonStatus
from api.modules.badges.service import BadgeView, OwnedBadge
from api.modules.classrooms.lessons import Lesson, Timetable, lesson_length
from api.modules.classrooms.service import Student
from api.modules.me.projection import (
    Workload,
    credit_gain,
    credited_hours,
    project_hours,
    valid_workload,
)
from api.modules.me.subjects_repository import ProjectionCurriculum
from api.modules.wrapped.warmup import wrapped_semesters
from api.schemas import ProfessorRef, UserSubject, normalize

# Segunda a sábado, pela numeração ISO.
SCHOOL_DAYS = range(1, 7)
SATURDAY = 5
MORNING_BEFORE = time(8, 30)
TOUGHEST_WEEKDAYS_MAX = 2
NIGHT_FROM = time(18)
TIME_SLOT_ATTENDANCE_MIN = 60
TIME_SLOT_LESSONS_MIN = 20
LEAST_LOVED_LIMIT = 3
# Menos amadas: aulas com chamada suficientes e frequência abaixo do limite.
LEAST_LOVED_LESSONS_MIN = 20
LEAST_LOVED_ATTENDANCE_MAX = 0.9
MOST_LOVED_ATTENDANCE_MIN = 0.9
PROFESSORS_LIMIT = 3
CLASSMATES_LIMIT = 5
MULTITASK_SUBJECTS_MIN = 7
MARATHON_HOURS_MIN = 600
QUASE_LA_INTEGRALIZATION_MIN = 90


class Persona(StrEnum):
    QUASE_LA = "quase_la"
    MAJESTADE_SS = "majestade_ss"
    FOGUETE = "foguete"
    MULTITAREFAS = "multitarefas"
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
    current: bool = False
    schedule: str | None = None
    lessons: Sequence[Lesson] = ()
    students: Sequence[Student] = ()


class SubjectsSummary(BaseModel):
    count: int
    hours: int
    semesters: list[str]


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
    # Horas de relógio em sala.
    hours: int
    percentage: int
    # Aulas cedo e à noite.
    morning: int
    night: int
    weekdays: list[WeekdayAttendance]
    # Os dias com mais faltas; vazio sem faltas ou com mais de dois empatados.
    toughest_weekdays: list[int]


@dataclass(frozen=True)
class _Attendance:
    summary: AttendanceSummary
    morning_present: int
    morning_lessons: int
    night_present: int
    night_lessons: int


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


class GradeCount(BaseModel):
    grade: Grade
    count: int


class GradesSummary(BaseModel):
    counts: list[GradeCount]
    total: int
    best: list[str]
    # Turmas do ano ainda sem menção lançada.
    pending: int


@dataclass(frozen=True)
class Course:
    workload: Workload
    curriculum: ProjectionCurriculum
    previous: dict[str, int | None]
    elective_limit: int | None
    approvals: dict[str, int | None]


class CourseProgress(BaseModel):
    """Integralização antes e depois do ano, com as matérias em curso previstas."""

    start: float
    end: float
    hours: int


class WrappedComparisons(BaseModel):
    """Percentis do aluno frente a colegas do mesmo curso ou semestre no ano."""

    # Porcentagem de alunos do mesmo curso com avanço de integralização menor no ano.
    integralization_percentile: int | None = None
    # Porcentagem de alunos do mesmo semestre (todos os cursos) com menos horas estimadas em sala.
    attendance_hours_percentile: int | None = None
    # Porcentagem de alunos do mesmo curso com menos menções SS no ano.
    ss_percentile: int | None = None


class Wrapped(BaseModel):
    year: int
    partial_members: bool = False
    # Ano do aluno na UnB contando o de ingresso; nulo sem semestre de ingresso.
    campus_year: int | None
    subjects: SubjectsSummary
    attendance: AttendanceSummary | None
    least_loved: list[SubjectAttendance]
    most_loved: SubjectAttendance | None
    professors: list[Person]
    classmates: ClassmatesSummary | None
    grades: GradesSummary | None
    course_progress: CourseProgress | None
    comparisons: WrappedComparisons | None = None
    persona: Persona
    unlocked_personas: list[Persona]
    # Emblemas das personas desbloqueadas que estão no catálogo e o usuário ainda não tem.
    badges: list[BadgeView] = []
    # Se o emblema deste Wrapped já foi resgatado.
    badge_claimed: bool = False
    claimed_badge: OwnedBadge | None = None


def build_wrapped(
    year: int,
    today: date,
    registration: str,
    classrooms: Sequence[YearClassroom],
    *,
    entry_semester: str | None = None,
    course: Course | None = None,
    integralization: float | None = None,
    shared_classrooms: Mapping[str, int] | None = None,
) -> Wrapped:
    """Junta as turmas do ano numa retrospectiva; só conta a chamada do SIGAA até `today`."""
    own = sorted(
        (item for item in classrooms if item.semester in wrapped_semesters(year)),
        key=lambda item: (
            item.semester,
            item.subject.name,
            item.subject.code,
            item.id,
        ),
    )
    lessons = {item.id: _counted(item.lessons, today) for item in own}
    per_subject = [
        _subject_attendance(item, lessons[item.id]) for item in own if item.lessons
    ]
    presences = {subject.classroom_id: subject.presences for subject in per_subject}

    least_loved, most_loved = _loved(
        per_subject,
        {item.id: sum(map(_registered, lessons[item.id])) for item in own},
    )
    subjects = _subjects(own)
    planned_morning, planned_night = _planned_slot_lessons(own, today)
    attendance = _attendance(
        [lesson for item in own for lesson in lessons[item.id]],
        morning=planned_morning,
        night=planned_night,
    )
    classmates = _classmates(own, registration, presences, shared_classrooms or {})
    grades = _grades(own)
    progress = _course_progress(own, course, integralization)
    unlocked_personas = _unlocked_personas(
        attendance,
        grades=grades,
        progress=progress,
        integralization=integralization if own else None,
        semester_subjects=_max_subjects_in_semester(own),
        has_saturday_class=any(
            SATURDAY in Timetable.parse(item.schedule).sessions for item in own
        ),
        classmates=classmates.total if classmates else 0,
        hours=subjects.hours,
    )
    return Wrapped(
        year=year,
        campus_year=_campus_year(year, entry_semester),
        subjects=subjects,
        attendance=attendance.summary if attendance else None,
        least_loved=least_loved,
        most_loved=most_loved,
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
        grades=grades,
        course_progress=progress,
        persona=unlocked_personas[0],
        unlocked_personas=unlocked_personas,
    )


def _campus_year(year: int, entry_semester: str | None) -> int | None:
    if (
        not entry_semester
        or len(entry_semester) < 4
        or not entry_semester[:4].isdigit()
    ):
        return None
    campus_year = year - int(entry_semester[:4]) + 1
    return campus_year if campus_year >= 1 else None


def _counted(lessons: Iterable[Lesson], today: date) -> list[Lesson]:
    """Só a chamada do SIGAA até hoje: as marcações do aluno ficam de fora."""
    return [
        lesson
        for lesson in lessons
        if lesson.occurred_on <= today and not lesson.marked
    ]


def _subjects(classrooms: Sequence[YearClassroom]) -> SubjectsSummary:
    return SubjectsSummary(
        count=len({item.subject.code for item in classrooms}),
        hours=sum(item.subject.hours or 0 for item in classrooms),
        semesters=sorted({item.semester for item in classrooms}),
    )


def _max_subjects_in_semester(classrooms: Sequence[YearClassroom]) -> int:
    subjects = {(item.semester, item.subject.code) for item in classrooms}
    counts = Counter(semester for semester, _ in subjects)
    return max(counts.values(), default=0)


def _loved(
    subjects: Sequence[SubjectAttendance], registered: Mapping[UUID, int]
) -> tuple[list[SubjectAttendance], SubjectAttendance | None]:
    """Menos (< 90% com aulas suficientes) e mais amada (>= 90%), independentes entre si."""
    least = sorted(
        (
            subject
            for subject in subjects
            if registered[subject.classroom_id] >= LEAST_LOVED_LESSONS_MIN
            and 1 - subject.absence_rate < LEAST_LOVED_ATTENDANCE_MAX
        ),
        key=lambda subject: (-subject.absence_rate, -subject.absences),
    )[:LEAST_LOVED_LIMIT]
    most = min(
        (
            subject
            for subject in subjects
            if subject.presences
            and 1 - subject.absence_rate >= MOST_LOVED_ATTENDANCE_MIN
        ),
        key=lambda subject: (subject.absence_rate, -subject.presences),
        default=None,
    )
    return least, most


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


def _planned_slot_lessons(
    classrooms: Sequence[YearClassroom], today: date
) -> tuple[int, int]:
    """Aulas previstas cedo e à noite pelo horário e calendário dos semestres."""
    days_by_semester: dict[str, tuple[date, ...]] = {}
    morning = 0
    night = 0
    for item in classrooms:
        if not item.schedule:
            continue
        days = days_by_semester.get(item.semester)
        if days is None:
            days = tuple(
                day
                for day in academic_calendar.class_days(item.semester)
                if day <= today
            )
            days_by_semester[item.semester] = days
        for _day, period in Timetable.parse(item.schedule).plan(days):
            if period.start < MORNING_BEFORE:
                morning += 1
            if period.start >= NIGHT_FROM:
                night += 1
    return morning, night


def _attendance(
    lessons: Sequence[Lesson], *, morning: int, night: int
) -> _Attendance | None:
    """Presenças e faltas em horas-aula; aulas, sequência e horários em aulas."""
    registered = [lesson for lesson in lessons if _registered(lesson)]
    if not registered:
        return None
    morning_registered = [
        lesson
        for lesson in registered
        if lesson.start_time is not None and lesson.start_time < MORNING_BEFORE
    ]
    night_registered = [
        lesson
        for lesson in registered
        if lesson.start_time is not None and lesson.start_time >= NIGHT_FROM
    ]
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
    most_absences = max((day.absences for day in weekdays), default=0)
    toughest = [
        day.weekday
        for day in weekdays
        if most_absences and day.absences == most_absences
    ]
    minutes = sum(
        _minutes(lesson.end_time) - _minutes(lesson.start_time)
        for lesson in attended
        if lesson.start_time and lesson.end_time
    )
    total = presences + absences
    summary = AttendanceSummary(
        lessons=len(registered),
        presences=presences,
        absences=absences,
        hours=round(minutes / 60),
        percentage=round(100 * presences / total) if total else 0,
        morning=morning,
        night=night,
        weekdays=weekdays,
        toughest_weekdays=toughest if len(toughest) <= TOUGHEST_WEEKDAYS_MAX else [],
    )
    return _Attendance(
        summary,
        morning_present=sum(bool(_presence(lesson)) for lesson in morning_registered),
        morning_lessons=len(morning_registered),
        night_present=sum(bool(_presence(lesson)) for lesson in night_registered),
        night_lessons=len(night_registered),
    )


def _minutes(moment: time) -> int:
    return moment.hour * 60 + moment.minute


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
    course: Course | None,
    integralization: float | None,
) -> CourseProgress | None:
    """Estima o avanço anual sobre o total oficial já integralizado."""
    if course is None or not valid_workload(course.workload) or integralization is None:
        return None
    if not 0 < integralization < 100:
        return None
    workload = course.workload
    official = course.previous | course.approvals
    ongoing = {}
    for item in classrooms:
        if item.current and item.grade is None:
            code = normalize(item.subject.code)
            hours = course.curriculum.hours.get(code, item.subject.hours)
            if hours and hours > 0:
                ongoing[code] = hours
    before = credited_hours(course.curriculum, course.previous, course.elective_limit)
    after = credited_hours(course.curriculum, official, course.elective_limit)

    concluded = credit_gain(workload, before, after, projected=False).total
    forecast = project_hours(
        workload, course.curriculum, official, ongoing, course.elective_limit
    ).total
    completed = workload.total - (
        workload.pending_mandatory
        + workload.pending_optional
        + workload.pending_complementary
    )
    start = max(0, completed - concluded)
    end = min(workload.total, max(0, completed + forecast))
    if end <= start:
        return None
    return CourseProgress(
        start=round(start * 100 / workload.total, 1),
        end=round(end * 100 / workload.total, 1),
        hours=end - start,
    )


def _reaches_time_slot_attendance(present: int, registered: int) -> bool:
    return (
        registered >= TIME_SLOT_LESSONS_MIN
        and present * 100 >= registered * TIME_SLOT_ATTENDANCE_MIN
    )


def _unlocked_personas(
    attendance: _Attendance | None,
    *,
    grades: GradesSummary | None,
    progress: CourseProgress | None,
    integralization: float | None,
    semester_subjects: int,
    has_saturday_class: bool,
    classmates: int,
    hours: int,
) -> list[Persona]:
    stats = attendance.summary if attendance else None
    ss = (
        next((item.count for item in grades.counts if item.grade is Grade.SS), 0)
        if grades
        else 0
    )
    # As personalidades mais raras vêm antes.
    rules = [
        (
            Persona.MAJESTADE_SS,
            grades is not None and grades.total > 0 and ss / grades.total > 0.6,
        ),
        (
            Persona.FOGUETE,
            progress is not None and round(progress.end - progress.start, 1) >= 20,
        ),
        (Persona.MULTITAREFAS, semester_subjects >= MULTITASK_SUBJECTS_MIN),
        (
            Persona.INABALAVEL,
            stats is not None and stats.percentage >= 95,
        ),
        (Persona.SABADO, has_saturday_class),
        (
            Persona.QUASE_LA,
            integralization is not None
            and integralization >= QUASE_LA_INTEGRALIZATION_MIN,
        ),
        (
            Persona.MATINAL,
            attendance is not None
            and _reaches_time_slot_attendance(
                attendance.morning_present, attendance.morning_lessons
            ),
        ),
        (
            Persona.NOTURNA,
            attendance is not None
            and _reaches_time_slot_attendance(
                attendance.night_present, attendance.night_lessons
            ),
        ),
        (
            Persona.ESTRATEGISTA,
            stats is not None and stats.percentage <= 80,
        ),
        (Persona.MARATONA, hours >= MARATHON_HOURS_MIN),
        (Persona.SOCIAL, classmates >= 400),
    ]
    return [persona for persona, matches in rules if matches] or [Persona.CONSTANTE]
