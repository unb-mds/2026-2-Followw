from collections import Counter
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from dataclasses import field as data_field
from datetime import date, datetime
from uuid import UUID, uuid4

import sigaa_client
from sigaa_client import AttendanceStatus
from sqlalchemy import (
    ColumnElement,
    case,
    cast,
    delete,
    exists,
    func,
    select,
    true,
    tuple_,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager, joinedload, undefer

from api import academic_calendar
from api.academic_calendar import parse_semester
from api.db.base import POSTGRES_INTEGER_MAX
from api.db.courses import course_ids
from api.db.enums import ClassroomRole, ClassroomStatus, LessonStatus
from api.db.models import (
    Classroom,
    ClassroomParticipant,
    Lesson,
    LessonAttendance,
    OwnLink,
    Subject,
    User,
)
from api.db.professors import (
    SeenProfessor,
    save_classroom_professors,
    save_professors,
)
from api.db.units import unit_ids
from api.logger import log_result
from api.modules.classrooms.lessons import (
    FrequencySummary,
    Period,
    Timetable,
    lesson_order,
    positioned,
)
from api.schemas import normalize

# Vínculo com turma e componente, no mesmo join que os filtros usam.
_OWN = (
    select(ClassroomParticipant)
    .join(ClassroomParticipant.classroom)
    .join(Classroom.subject)
    .options(
        contains_eager(ClassroomParticipant.classroom).contains_eager(Classroom.subject)
    )
)
# Só quem ainda está na turma pode trancá-la ao sair.
_ENROLLED = (None, ClassroomStatus.CURSANDO)


def _lock(link: ClassroomParticipant, locked_at: datetime) -> None:
    if link.role == ClassroomRole.ALUNO and link.status in _ENROLLED:
        link.status = ClassroomStatus.TRANCADO
        link.locked_at = locked_at


@dataclass
class GradeResolution:
    grades: dict[tuple[str, str, str], sigaa_client.Grade] = data_field(
        default_factory=dict
    )
    reasons: dict[tuple[str, str], set[str]] = data_field(default_factory=dict)
    rejected: dict[tuple[str, str, str], str] = data_field(default_factory=dict)

    def log(self, links: Sequence[OwnLink] = ()) -> None:
        if not self.reasons:
            return
        # Uma disciplina no semestre pode ter várias turmas e mais de um motivo.
        pending: dict[tuple[str, str], set[str]] = {}
        for link in links:
            classroom = link.row.classroom
            pair = (classroom.subject_code, classroom.semester)
            if link.row.role != ClassroomRole.ALUNO or pair not in self.reasons:
                continue
            reasons = pending.setdefault(pair, set())
            key = (*pair, classroom.number)
            if key in self.rejected:
                reasons.add(self.rejected[key])
                reasons.update(self.reasons[pair] - {"classroom_mismatch"})
            elif key not in self.grades:
                reasons.update(self.reasons[pair])

        counts = Counter()
        for pair, fallback in self.reasons.items():
            counts.update(pending.get(pair, fallback))
        resolved = sum(not reasons for reasons in pending.values())
        log_result(
            grade_conflicts=len(self.reasons),
            resolved_conflicts=resolved,
            unresolved_conflicts=len(self.reasons) - resolved,
            conflict_reasons=",".join(f"{key}={counts[key]}" for key in sorted(counts)),
        )


class ClassroomRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._lessons = LessonRepository(session)

    async def list_by_user_id(
        self, user_id: UUID, *, with_statistics: bool = False
    ) -> list[OwnLink]:
        """Vínculos da lista de turmas do próprio usuário, com turma e componente."""
        query = _OWN
        if with_statistics:
            query = query.options(
                contains_eager(ClassroomParticipant.classroom).undefer(
                    Classroom.statistics
                )
            )
        rows = await self._session.scalars(
            query.where(
                ClassroomParticipant.user_id == user_id,
                ClassroomParticipant.front_end_id.is_not(None),
            )
        )
        return [OwnLink.of(row) for row in rows]

    async def list_student_links(
        self, user_id: UUID, until: str | None
    ) -> list[OwnLink]:
        """Vínculos de aluno da lista do próprio usuário, até o semestre `until`."""
        limit = parse_semester(until) if until else None
        if limit is None:
            return []
        return [
            link
            for link in await self.list_by_user_id(user_id)
            if link.row.role == ClassroomRole.ALUNO
            and (term := parse_semester(link.row.classroom.semester))
            and term <= limit
        ]

    async def offer_semester(self) -> str | None:
        """O semestre mais recente entre as turmas gravadas."""
        values = await self._session.scalars(select(Classroom.semester).distinct())
        return max(
            (value for value in values if parse_semester(value)),
            key=parse_semester,
            default=None,
        )

    async def offered_subject_codes(self, semester: str | None) -> list[str]:
        return list(
            await self._session.scalars(
                select(Classroom.subject_code).where(Classroom.semester == semester)
            )
        )

    async def get(self, classroom_id: UUID) -> Classroom | None:
        return await self._session.get(Classroom, classroom_id)

    async def get_statistics(self, classroom_id: UUID) -> Classroom | None:
        return await self._session.get(
            Classroom, classroom_id, options=[undefer(Classroom.statistics)]
        )

    async def get_teaching_plan(self, classroom_id: UUID) -> Classroom | None:
        return await self._session.get(
            Classroom, classroom_id, options=[undefer(Classroom.teaching_plan)]
        )

    async def get_by_id(self, user_id: UUID, classroom_id: str) -> OwnLink | None:
        try:
            parsed = UUID(classroom_id)
        except ValueError:
            return None
        return await self._own(
            ClassroomParticipant.user_id == user_id,
            ClassroomParticipant.front_end_id.is_not(None),
            ClassroomParticipant.classroom_id == parsed,
        )

    async def get_by_sigaa_id(self, user_id: UUID, sigaa_id: str) -> OwnLink | None:
        # Cabe no INTEGER da coluna; fora disso nem chega ao banco.
        if (
            not sigaa_id.isdecimal()
            or (numeric_id := int(sigaa_id)) > POSTGRES_INTEGER_MAX
        ):
            return None
        return await self._own(
            ClassroomParticipant.user_id == user_id,
            ClassroomParticipant.front_end_id.is_not(None),
            Classroom.sigaa_id == numeric_id,
        )

    async def save_grades(
        self,
        user: User,
        grades: Sequence[sigaa_client.ClassroomGrade],
        synced_at: datetime | None,
        resolved: GradeResolution,
    ) -> None:
        by_subject = {
            (normalize(item.subject_code), item.semester): item.grade
            for item in grades
            if not item.conflicting_grades
        }
        links = await self.list_by_user_id(user.id)
        for link in links:
            classroom = link.row.classroom
            key = (classroom.subject_code, classroom.semester)
            classroom_key = (*key, classroom.number)
            # Disciplina ausente do relatório mantém a menção gravada.
            if key in by_subject:
                link.row.grade = by_subject[key]
            elif (
                link.row.role == ClassroomRole.ALUNO
                and classroom_key in resolved.grades
            ):
                link.row.grade = resolved.grades[classroom_key]
        if synced_at is not None:
            user.grades_synced_at = synced_at
        await self._session.flush()
        resolved.log(links)

    async def fill_missing_grades(
        self, user_id: UUID, grades: Sequence[sigaa_client.ClassroomGrade]
    ) -> None:
        """Preenche só menções ausentes em vínculos de aluno, sem tocar `grades_synced_at`."""
        by_subject = {
            (normalize(item.subject_code), item.semester): item.grade
            for item in grades
            if item.grade is not None
        }
        if not by_subject:
            return
        updates: dict[UUID, str] = {}
        matched: list[ClassroomParticipant] = []
        for link in await self.list_by_user_id(user_id):
            if link.row.role != ClassroomRole.ALUNO or link.row.grade is not None:
                continue
            classroom = link.row.classroom
            grade = by_subject.get(
                (normalize(classroom.subject_code), classroom.semester)
            )
            if grade is not None:
                updates[link.row.id] = grade.value
                matched.append(link.row)
        if not updates:
            return
        await self._session.execute(
            update(ClassroomParticipant)
            .where(
                ClassroomParticipant.id.in_(updates),
                ClassroomParticipant.role == ClassroomRole.ALUNO,
                ClassroomParticipant.front_end_id.is_not(None),
                ClassroomParticipant.grade.is_(None),
            )
            .values(
                grade=cast(
                    case(updates, value=ClassroomParticipant.id),
                    ClassroomParticipant.grade.type,
                )
            )
            .execution_options(synchronize_session=False)
        )
        for row in matched:
            self._session.expire(row, ["grade"])

    async def save_classroom_participants(
        self,
        user: User,
        classrooms: Sequence[sigaa_client.Classroom],
        synced_at: datetime,
        *,
        refresh: bool = False,
    ) -> None:
        links = {
            link.classroom_id: link
            for link in await self._session.scalars(
                select(ClassroomParticipant).where(
                    ClassroomParticipant.user_id == user.id
                )
            )
        }
        keyed = [(key, item) for item in classrooms if (key := _classroom_key(item))]
        # O histórico tem dezenas de turmas: turmas e componentes vêm de uma vez.
        saved = await self._classrooms_by_key([key for key, _ in keyed])
        subjects = await self._subjects({key[0] for key, _ in keyed})
        units = await unit_ids(self._session, {item.subject.unit for _, item in keyed})
        seen: set[UUID] = set()
        current: list[Classroom] = []
        for key, item in keyed:
            classroom = saved.get(key)
            # Turma de semestre passado quase não muda: só é regravada num refresh.
            if classroom is None or item.current or refresh:
                classroom = saved[key] = await self._save_classroom(
                    key, item, classroom, subjects, units
                )
            if item.current:
                current.append(classroom)
            link = links.get(classroom.id)
            if link is None:
                link = ClassroomParticipant(
                    user_id=user.id, classroom_id=classroom.id, role=ClassroomRole.ALUNO
                )
                self._session.add(link)
                links[classroom.id] = link
            if link.front_end_id is None:
                # Turma nova na lista: a menção dela só vem num novo relatório.
                user.grades_synced_at = None
            link.front_end_id = item.id
            link.current = item.current
            if link.role == ClassroomRole.ALUNO:
                link.status = academic_calendar.member_status(classroom.semester)
                link.locked_at = None
            seen.add(classroom.id)

        # Vínculos que só vieram da lista de participantes não são desta listagem.
        for classroom_id, link in links.items():
            if link.front_end_id is None or classroom_id in seen:
                continue
            # Como na lista de participantes: a turma some da lista, mas o vínculo
            # fica como trancado.
            link.front_end_id = None
            link.current = False
            _lock(link, synced_at)
        # Turma de semestre passado fica só com as aulas que o SIGAA publicou.
        await self._lessons.plan(current, synced_at)
        user.classrooms_synced_at = synced_at
        await self._session.flush()

    async def list_members(self, classroom_id: UUID) -> list[ClassroomParticipant]:
        return await self._links(classroom_id, ClassroomParticipant.member.is_(True))

    async def students_by_classroom(
        self, classroom_ids: Collection[UUID]
    ) -> dict[UUID, tuple[datetime, list[tuple[str, str, str | None]]]]:
        """Matrícula, nome e foto dos alunos de cada turma com membros já salvos."""
        synced = await self._session.execute(
            select(Classroom.id, Classroom.members_synced_at).where(
                Classroom.id.in_(classroom_ids),
                Classroom.members_synced_at.is_not(None),
            )
        )
        students = {classroom_id: (synced_at, []) for classroom_id, synced_at in synced}
        if not students:
            return {}
        rows = await self._session.execute(
            select(
                ClassroomParticipant.classroom_id,
                User.registration,
                User.name,
                User.photo,
            )
            .join(ClassroomParticipant.user)
            .where(
                ClassroomParticipant.classroom_id.in_(students),
                ClassroomParticipant.member.is_(True),
                ClassroomParticipant.role == ClassroomRole.ALUNO,
                User.registration.is_not(None),
            )
            .order_by(User.name)
        )
        for classroom_id, registration, name, photo in rows:
            students[classroom_id][1].append((registration, name, photo))
        return students

    async def shared_classrooms(
        self, classroom_ids: Collection[UUID]
    ) -> dict[str, int]:
        """Em quantas dessas turmas cada aluno aparece, só nas com membros já salvos."""
        if not classroom_ids:
            return {}
        rows = await self._session.execute(
            select(User.registration, func.count(ClassroomParticipant.classroom_id))
            .join(ClassroomParticipant.user)
            .join(ClassroomParticipant.classroom)
            .where(
                ClassroomParticipant.classroom_id.in_(classroom_ids),
                ClassroomParticipant.member.is_(True),
                ClassroomParticipant.role == ClassroomRole.ALUNO,
                Classroom.members_synced_at.is_not(None),
                User.registration.is_not(None),
            )
            .group_by(User.registration)
        )
        return {registration: count for registration, count in rows if registration}

    async def save_members(
        self,
        classroom_id: UUID,
        members: Sequence[sigaa_client.ClassroomMember],
        synced_at: datetime,
    ) -> None:
        classroom = await self._session.get_one(Classroom, classroom_id)
        # Só discente tem matrícula, e é ela que identifica o usuário.
        students = [
            m
            for m in members
            if m.role != sigaa_client.ClassroomRole.PROFESSOR and m.registration
        ]
        if isinstance(members, sigaa_client.ClassroomMembersWithoutFaculty):
            log_result(reason="missing_faculty_section")
        else:
            professor_members = [
                m for m in members if m.role == sigaa_client.ClassroomRole.PROFESSOR
            ]
            units = await unit_ids(
                self._session, {_department(m) for m in professor_members}
            )
            professors = await save_professors(
                self._session,
                [
                    SeenProfessor(
                        name=m.name,
                        email=m.email,
                        person_id=m.person_id,
                        photo=m.photo,
                        unit_id=units.get(_department(m) or ""),
                    )
                    for m in professor_members
                ],
            )
            await save_classroom_professors(self._session, {classroom_id: professors})

        links = {link.user_id: link for link in await self._links(classroom_id)}
        # Turma grande tem milhares de participantes: os usuários vêm de uma vez.
        users = await self._member_users(students)
        courses = await course_ids(
            self._session, {(m.course, m.unit) for m in students}
        )
        # Mesma ordem de bloqueio de sync_classrooms: usuários antes da turma.
        saved = [(m, self._save_member(m, users, courses)) for m in students]
        await self._session.flush()

        present = academic_calendar.member_status(classroom.semester)
        seen: set[UUID] = set()
        for member, user in saved:
            link = links.get(user.id)
            if link is None:
                link = ClassroomParticipant(user_id=user.id, classroom_id=classroom_id)
                self._session.add(link)
                links[user.id] = link
            link.role = ClassroomRole(member.role.value)
            link.status = present if link.role == ClassroomRole.ALUNO else None
            link.locked_at = None
            link.member = True
            seen.add(user.id)

        for user_id, link in links.items():
            if user_id in seen:
                continue
            link.member = False
            if link.role == ClassroomRole.ALUNO:
                _lock(link, synced_at)
            # O vínculo da lista de turmas do próprio usuário não é desta listagem.
            elif link.front_end_id is None:
                await self._session.delete(link)
        classroom.members_synced_at = synced_at
        await self._session.flush()

    async def save_statistics(
        self,
        classroom_id: UUID,
        shares: Sequence[sigaa_client.StatisticsShare],
        synced_at: datetime,
    ) -> None:
        classroom = await self._session.get_one(Classroom, classroom_id)
        classroom.statistics = [share.model_dump(mode="json") for share in shares]
        classroom.statistics_synced_at = synced_at
        await self._session.flush()

    async def save_teaching_plan(
        self,
        classroom_id: UUID,
        plan: sigaa_client.ClassroomTeachingPlan | None,
        synced_at: datetime,
    ) -> None:
        classroom = await self._session.get_one(Classroom, classroom_id)
        classroom.teaching_plan = (
            plan.model_dump(mode="json") if plan is not None else None
        )
        classroom.teaching_plan_synced_at = synced_at
        await self._session.flush()

    async def _own(self, *where: ColumnElement[bool]) -> OwnLink | None:
        row = await self._session.scalar(_OWN.where(*where))
        return OwnLink.of(row) if row is not None else None

    async def _links(
        self, classroom_id: UUID, *where: ColumnElement[bool]
    ) -> list[ClassroomParticipant]:
        return list(
            await self._session.scalars(
                select(ClassroomParticipant)
                .where(ClassroomParticipant.classroom_id == classroom_id, *where)
                .options(joinedload(ClassroomParticipant.user, innerjoin=True))
            )
        )

    async def _classrooms_by_key(
        self, keys: Sequence[_ClassroomKey]
    ) -> dict[_ClassroomKey, Classroom]:
        if not keys:
            return {}
        rows = await self._session.scalars(
            select(Classroom).where(
                tuple_(
                    Classroom.subject_code, Classroom.number, Classroom.semester
                ).in_(keys)
            )
        )
        return {(row.subject_code, row.number, row.semester): row for row in rows}

    async def _subjects(self, codes: Collection[str]) -> dict[str, Subject]:
        if not codes:
            return {}
        rows = await self._session.scalars(
            select(Subject).where(Subject.code.in_(codes))
        )
        return {row.code: row for row in rows}

    def _save_subject(
        self,
        code: str,
        item: sigaa_client.Subject,
        subjects: dict[str, Subject],
        units: Mapping[str, int],
    ) -> None:
        subject = subjects.get(code)
        if subject is None:
            subject = subjects[code] = Subject(code=code)
            self._session.add(subject)

        subject.name = item.name
        subject.hours = item.hours or subject.hours
        # A unidade ofertante do seed vale mais que o palpite pelo prefixo do local.
        subject.unit_id = subject.unit_id or units.get(item.unit or "")

    async def _save_classroom(
        self,
        key: _ClassroomKey,
        item: sigaa_client.Classroom,
        classroom: Classroom | None,
        subjects: dict[str, Subject],
        units: Mapping[str, int],
    ) -> Classroom:
        code, number, semester = key
        self._save_subject(code, item.subject, subjects, units)
        if classroom is None:
            # O id vem antes do flush: o vínculo aponta para ele.
            classroom = Classroom(
                id=uuid4(), subject_code=code, number=number, semester=semester
            )
            self._session.add(classroom)

        # A turma é compartilhada: quem vê só o histórico não apaga a sala que o
        # portal de outro aluno trouxe.
        classroom.sigaa_id = item.sigaa_id or classroom.sigaa_id
        schedule = item.schedule or classroom.schedule
        if schedule != classroom.schedule:
            await self._lessons.reset(classroom)
        classroom.schedule = schedule
        classroom.room = item.room or classroom.room

        return classroom

    async def _member_users(
        self, members: Sequence[sigaa_client.ClassroomMember]
    ) -> dict[str, User]:
        registrations = {m.registration for m in members if m.registration}
        users: dict[str, User] = {}
        for user in await self._session.scalars(
            select(User).where(
                User.registration.in_(registrations)
                | User.old_registration.in_(registrations)
            )
        ):
            for registration in (user.registration, user.old_registration):
                if registration is not None:
                    users[registration] = user
        return users

    def _save_member(
        self,
        member: sigaa_client.ClassroomMember,
        users: dict[str, User],
        courses: Mapping[tuple[str, str], int],
    ) -> User:
        assert member.registration is not None
        user = users.get(member.registration)
        if user is None:
            # O id é gerado aqui porque o vínculo precisa dele antes do flush.
            user = users[member.registration] = User(
                id=uuid4(), name=member.name, registration=member.registration
            )
            self._session.add(user)

        # O perfil de quem já logou é mais confiável: só completa o que falta.
        shadow = user.profile_synced_at is None
        if shadow:
            user.name = member.name
        for field in ("photo", "email"):
            value = getattr(member, field)
            if value is not None and (shadow or getattr(user, field) is None):
                setattr(user, field, value)
        course_id = courses.get((member.course or "", member.unit or ""))
        if course_id is not None and (shadow or user.course_id is None):
            user.course_id = course_id

        return user


class LessonRepository:
    """As aulas da turma, criadas uma vez pelo horário e calendário."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def plan(
        self, classrooms: Collection[Classroom], created_at: datetime
    ) -> None:
        """Cria as aulas das turmas que ainda não as têm; as excluídas não voltam."""
        plans = {
            classroom.id: (classroom, planned)
            for classroom in classrooms
            if classroom.lessons_created_at is None
            and (
                planned := Timetable.parse(classroom.schedule).plan(
                    academic_calendar.class_days(classroom.semester)
                )
            )
        }
        if not plans:
            return
        # Aulas que o SIGAA publicou antes do plano entram nele.
        published = {
            (lesson.classroom_id, lesson.occurred_on, lesson.start_time): lesson
            for lesson in await self._session.scalars(
                select(Lesson).where(Lesson.classroom_id.in_(plans))
            )
        }
        for classroom, planned in plans.values():
            for day, period in planned:
                lesson = published.get((classroom.id, day, period.start))
                if lesson is None:
                    lesson = _new_lesson(classroom.id, day, period)
                    self._session.add(lesson)
                lesson.scheduled = True
            classroom.lessons_created_at = created_at

    async def reset(self, classroom: Classroom) -> None:
        """Apaga as aulas para um novo plano, se nenhuma tem a situação de um aluno."""
        if classroom.lessons_created_at is None:
            return
        lessons = select(Lesson.id).where(Lesson.classroom_id == classroom.id)
        if await self._session.scalar(
            select(exists().where(LessonAttendance.lesson_id.in_(lessons)))
        ):
            return
        await self._session.execute(
            delete(Lesson).where(Lesson.classroom_id == classroom.id)
        )
        classroom.lessons_created_at = None


class FrequencyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_summaries(
        self, classroom_participant_ids: Collection[UUID]
    ) -> dict[UUID, tuple[FrequencySummary, datetime]]:
        """O resumo da frequência de cada vínculo sincronizado e quando foi lido."""
        rows = await self._session.execute(
            select(
                ClassroomParticipant.id,
                ClassroomParticipant.frequency_synced_at,
                ClassroomParticipant.frequency_status,
                Classroom.progress_taught,
                Classroom.progress_total,
                Classroom.progress_percentage,
            )
            .join(ClassroomParticipant.classroom)
            .where(
                ClassroomParticipant.id.in_(classroom_participant_ids),
                ClassroomParticipant.frequency_synced_at.is_not(None),
            )
        )
        return {
            link_id: (
                FrequencySummary(
                    progress=sigaa_client.ClassroomProgress(
                        taught=taught, total=total, percentage=percentage
                    )
                    if taught is not None
                    and total is not None
                    and percentage is not None
                    else None,
                    frequency_status=status,
                ),
                synced_at,
            )
            for link_id, synced_at, status, taught, total, percentage in rows
        }

    async def get_lesson(self, classroom_id: UUID, lesson_id: UUID) -> Lesson | None:
        lesson = await self._session.get(Lesson, lesson_id)
        return lesson if lesson and lesson.classroom_id == classroom_id else None

    async def list_lessons(
        self,
        participants: Collection[ClassroomParticipant],
        between: tuple[date, date] | None = None,
    ) -> dict[UUID, list[tuple[Lesson, LessonAttendance | None]]]:
        """As aulas de cada turma com a situação do participante, inclusive das sem aula."""
        lessons: dict[UUID, list[tuple[Lesson, LessonAttendance | None]]] = {
            participant.classroom_id: [] for participant in participants
        }
        rows = await self._session.execute(
            select(Lesson, LessonAttendance)
            .outerjoin(
                LessonAttendance,
                (LessonAttendance.lesson_id == Lesson.id)
                & LessonAttendance.classroom_participant_id.in_(
                    [participant.id for participant in participants]
                ),
            )
            .where(
                Lesson.classroom_id.in_(lessons),
                Lesson.occurred_on.between(*between) if between else true(),
            )
        )
        for lesson, attendance in rows:
            lessons[lesson.classroom_id].append((lesson, attendance))
        return lessons

    async def save(
        self,
        classroom_participant_id: UUID,
        frequency: sigaa_client.ClassroomFrequency,
        timetable: Timetable,
        synced_at: datetime,
    ) -> None:
        """Grava a chamada do SIGAA nas aulas da turma e o resumo do aluno."""
        link = await self._session.get_one(
            ClassroomParticipant, classroom_participant_id
        )
        attendance = frequency.frequency
        lessons = await self._lessons_by_day(link.classroom_id)
        entries = self._match(
            link.classroom_id,
            lessons,
            attendance.entries if attendance else (),
            timetable,
        )
        await self._save_attendances(
            link.id, [lesson for day in lessons.values() for lesson in day], entries
        )
        await self._drop_unpublished(lessons, entries)

        summary = FrequencySummary.of(frequency)
        link.frequency_status = summary.frequency_status
        if summary.progress is not None:
            classroom = await self._session.get_one(Classroom, link.classroom_id)
            classroom.progress_taught = summary.progress.taught
            classroom.progress_total = summary.progress.total
            classroom.progress_percentage = summary.progress.percentage
        link.frequency_synced_at = synced_at
        await self._session.flush()

    async def save_mark(
        self, participant_id: UUID, lesson_id: UUID, status: LessonStatus
    ) -> bool:
        """`False` se o SIGAA já registrou a aula: a chamada não é sobrescrita."""
        attendance = await self._attendance(participant_id, lesson_id)
        if attendance is None:
            attendance = LessonAttendance(
                classroom_participant_id=participant_id, lesson_id=lesson_id
            )
            self._session.add(attendance)
        elif not attendance.marked:
            return False
        attendance.status = status
        attendance.marked = True
        attendance.absences = None
        await self._session.flush()
        return True

    async def delete_mark(self, participant_id: UUID, lesson_id: UUID) -> None:
        await self._session.execute(
            delete(LessonAttendance).where(
                LessonAttendance.classroom_participant_id == participant_id,
                LessonAttendance.lesson_id == lesson_id,
                LessonAttendance.marked.is_(True),
            )
        )

    async def _attendance(
        self, participant_id: UUID, lesson_id: UUID
    ) -> LessonAttendance | None:
        return await self._session.scalar(
            select(LessonAttendance).where(
                LessonAttendance.classroom_participant_id == participant_id,
                LessonAttendance.lesson_id == lesson_id,
            )
        )

    async def _lessons_by_day(self, classroom_id: UUID) -> dict[date, list[Lesson]]:
        lessons: dict[date, list[Lesson]] = {}
        rows = await self._session.scalars(
            select(Lesson).where(Lesson.classroom_id == classroom_id)
        )
        for lesson in sorted(rows, key=lesson_order):
            lessons.setdefault(lesson.occurred_on, []).append(lesson)
        return lessons

    def _match(
        self,
        classroom_id: UUID,
        lessons: dict[date, list[Lesson]],
        entries: Sequence[sigaa_client.AttendanceEntry],
        timetable: Timetable,
    ) -> dict[UUID, sigaa_client.AttendanceEntry]:
        """Cada entrada do SIGAA vai para a aula na mesma ordem do dia; sem ela, uma nova."""
        matched: dict[UUID, sigaa_client.AttendanceEntry] = {}
        for (day, position), entry in positioned(entries):
            day_lessons = lessons.setdefault(day, [])
            if position >= len(day_lessons):
                period = timetable.period(day, position)
                # O horário já usado no dia fica para a aula do plano.
                if period and period.start in {
                    other.start_time for other in day_lessons
                }:
                    period = None
                # Uma só aula sem horário por dia: as demais entradas ficam de fora.
                if period is None and any(
                    other.start_time is None for other in day_lessons
                ):
                    continue
                lesson = _new_lesson(classroom_id, day, period, scheduled=False)
                self._session.add(lesson)
                day_lessons.append(lesson)
            matched[day_lessons[position].id] = entry
        return matched

    async def _drop_unpublished(
        self,
        lessons: Mapping[date, Sequence[Lesson]],
        entries: Mapping[UUID, sigaa_client.AttendanceEntry],
    ) -> None:
        """Aulas fora do plano que o SIGAA retirou e ninguém tem situação nelas."""
        dropped = [
            lesson.id
            for day in lessons.values()
            for lesson in day
            if not lesson.scheduled and lesson.id not in entries
        ]
        if not dropped:
            return
        await self._session.flush()
        await self._session.execute(
            delete(Lesson).where(
                Lesson.id.in_(dropped),
                ~exists().where(LessonAttendance.lesson_id == Lesson.id),
            )
        )

    async def _save_attendances(
        self,
        participant_id: UUID,
        lessons: Sequence[Lesson],
        entries: Mapping[UUID, sigaa_client.AttendanceEntry],
    ) -> None:
        """A chamada do SIGAA substitui a marcação; sem ela, só a marcação fica."""
        attendances = {
            attendance.lesson_id: attendance
            for attendance in await self._session.scalars(
                select(LessonAttendance).where(
                    LessonAttendance.classroom_participant_id == participant_id,
                    LessonAttendance.lesson_id.in_([lesson.id for lesson in lessons]),
                )
            )
        }
        stale: list[UUID] = []
        for lesson in lessons:
            entry = entries.get(lesson.id)
            attendance = attendances.get(lesson.id)
            if entry is None or entry.status is AttendanceStatus.NAO_REGISTRADA:
                if attendance is not None and not attendance.marked:
                    stale.append(attendance.id)
                continue
            if attendance is None:
                attendance = LessonAttendance(
                    classroom_participant_id=participant_id, lesson_id=lesson.id
                )
                self._session.add(attendance)
            attendance.status = LessonStatus(entry.status.value)
            attendance.marked = False
            attendance.absences = entry.absences
        if stale:
            await self._session.execute(
                delete(LessonAttendance).where(LessonAttendance.id.in_(stale))
            )


def _new_lesson(
    classroom_id: UUID, day: date, period: Period | None, *, scheduled: bool = True
) -> Lesson:
    # O id vem antes do flush: a chamada do SIGAA aponta para ele.
    return Lesson(
        id=uuid4(),
        classroom_id=classroom_id,
        occurred_on=day,
        start_time=period.start if period else None,
        end_time=period.end if period else None,
        scheduled=scheduled,
    )


# A turma pelo componente, número e semestre.
type _ClassroomKey = tuple[str, str, str]


def _classroom_key(item: sigaa_client.Classroom) -> _ClassroomKey | None:
    # Turma só do portal vem sem número nem código: gravá-la duplicaria a do histórico.
    if not item.number or item.subject.code is None:
        return None
    return item.subject.code.strip().upper(), item.number, item.semester


def _department(member: sigaa_client.ClassroomMember) -> str | None:
    """`CAMPUS UNB GAMA: FCTE` -> `FCTE`, a sigla da unidade do docente."""
    if not member.unit:
        return None
    return member.unit.rpartition(":")[2].strip() or None
