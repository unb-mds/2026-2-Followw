from collections.abc import Collection, Mapping, Sequence
from datetime import date, datetime
from uuid import UUID, uuid4

import sigaa_client
from sigaa_client import AttendanceStatus
from sqlalchemy import ColumnElement, delete, exists, func, select, true, tuple_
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
    ClassroomPosts,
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
from api.modules.classrooms.lessons import (
    FrequencySummary,
    Period,
    Timetable,
    lesson_order,
    positioned,
)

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


class ClassroomRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._lessons = LessonRepository(session)

    async def list_by_user_id(self, user_id: UUID) -> list[OwnLink]:
        """Vínculos da lista de turmas do próprio usuário, com turma e componente."""
        rows = await self._session.scalars(
            _OWN.where(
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
        synced_at: datetime,
    ) -> None:
        by_subject = {
            (item.subject_code.strip().upper(), item.semester): item.grade
            for item in grades
        }
        for link in await self.list_by_user_id(user.id):
            classroom = link.row.classroom
            key = (classroom.subject_code, classroom.semester)
            # Disciplina ausente do relatório mantém a menção gravada.
            if key in by_subject:
                link.row.grade = by_subject[key]
        user.grades_synced_at = synced_at
        await self._session.flush()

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

    async def save_members(
        self,
        classroom_id: UUID,
        members: Sequence[sigaa_client.ClassroomMember],
        synced_at: datetime,
    ) -> None:
        classroom = await self._session.get_one(Classroom, classroom_id)
        professor_members = [
            m for m in members if m.role == sigaa_client.ClassroomRole.PROFESSOR
        ]
        # Só discente tem matrícula, e é ela que identifica o usuário.
        students = [
            m
            for m in members
            if m.role != sigaa_client.ClassroomRole.PROFESSOR and m.registration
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
        present = academic_calendar.member_status(classroom.semester)
        seen: set[UUID] = set()
        for member in students:
            user = self._save_member(member, users, courses)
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


class PostsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def latest_feed(
        self, classroom_ids: Collection[UUID], today: date, news_limit: int
    ) -> list[ClassroomPosts]:
        """As `news_limit` notícias mais novas e todas as avaliações de hoje em diante."""
        published = func.coalesce(
            ClassroomPosts.published_at, ClassroomPosts.published_on
        )
        news = (
            select(ClassroomPosts)
            .where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type == sigaa_client.PostType.NEWS,
            )
            .order_by(
                published.desc().nulls_last(),
                ClassroomPosts.classroom_id,
                ClassroomPosts.source_id,
            )
            .limit(news_limit)
        )
        assessments = (
            select(ClassroomPosts)
            .where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type == sigaa_client.PostType.ASSESSMENT,
                ClassroomPosts.starts_on >= today,
            )
            .order_by(
                ClassroomPosts.starts_on,
                ClassroomPosts.starts_at.nulls_last(),
                ClassroomPosts.classroom_id,
                ClassroomPosts.source_id,
            )
        )
        return [
            *await self._session.scalars(news),
            *await self._session.scalars(assessments),
        ]

    async def list_by_classroom(
        self, classroom_id: UUID, *, for_update: bool = False
    ) -> list[ClassroomPosts]:
        stmt = (
            select(ClassroomPosts)
            .where(ClassroomPosts.classroom_id == classroom_id)
            .order_by(
                func.coalesce(
                    ClassroomPosts.published_on,
                    ClassroomPosts.starts_on,
                    ClassroomPosts.ends_on,
                )
                .desc()
                .nulls_last(),
                ClassroomPosts.source_id.desc(),
            )
        )
        return list(
            await self._session.scalars(stmt.with_for_update() if for_update else stmt)
        )

    async def get(
        self, classroom_id: UUID, post_id: str, *, for_update: bool = False
    ) -> ClassroomPosts | None:
        stmt = select(ClassroomPosts).where(
            ClassroomPosts.classroom_id == classroom_id,
            ClassroomPosts.source_id == post_id,
        )
        return await self._session.scalar(
            stmt.with_for_update() if for_update else stmt
        )

    async def dashboard_keys(
        self, classroom_ids: Collection[UUID]
    ) -> set[
        tuple[
            UUID,
            sigaa_client.PostType,
            str,
            date | None,
            date | None,
            date | None,
        ]
    ]:
        """Notícias, avaliações e tarefas em cache, no formato em que a home as mostra."""
        rows = await self._session.execute(
            select(
                ClassroomPosts.classroom_id,
                ClassroomPosts.type,
                ClassroomPosts.title,
                ClassroomPosts.published_on,
                ClassroomPosts.starts_on,
                ClassroomPosts.ends_on,
            ).where(
                ClassroomPosts.classroom_id.in_(classroom_ids),
                ClassroomPosts.type.in_(
                    [sigaa_client.PostType.NEWS, sigaa_client.PostType.ASSESSMENT]
                )
                | (
                    (ClassroomPosts.type == sigaa_client.PostType.MATERIAL)
                    & ClassroomPosts.ends_on.is_not(None)
                ),
            )
        )
        return {
            (
                classroom_id,
                post_type,
                title,
                published_on,
                starts_on if post_type == sigaa_client.PostType.ASSESSMENT else None,
                ends_on if post_type == sigaa_client.PostType.MATERIAL else None,
            )
            for classroom_id, post_type, title, published_on, starts_on, ends_on in rows
        }

    async def save_list(
        self,
        classroom_id: UUID,
        posts: Sequence[sigaa_client.ClassroomPost],
        synced_at: datetime,
        *,
        refresh: bool = False,
    ) -> None:
        existing = {
            item.source_id: item
            for item in await self.list_by_classroom(classroom_id, for_update=True)
        }
        # Salva os tópicos antes dos materiais que os referenciam.
        for has_topic in (False, True):
            for item in posts:
                if (item.topic_id is not None) != has_topic:
                    continue
                cached = existing.get(item.id)
                if cached is None:
                    cached = ClassroomPosts(
                        classroom_id=classroom_id, source_id=item.id
                    )
                    self._session.add(cached)
                    existing[item.id] = cached
                elif item.type == sigaa_client.PostType.NEWS:
                    # Notícia editada: o texto é buscado de novo na próxima abertura.
                    if (cached.title, cached.published_on) != (
                        item.title,
                        item.published_on,
                    ):
                        cached.content_synced_at = None
                elif (
                    cached.content_synced_at is not None
                    and not refresh
                    and item.type != sigaa_client.PostType.ASSESSMENT
                    and not (
                        item.type == sigaa_client.PostType.MATERIAL
                        and (item.ends_on is not None or cached.ends_on is not None)
                    )
                ):
                    continue
                cached.type = item.type
                cached.sigaa_id = item.sigaa_id
                cached.topic_id = item.topic_id
                cached.title = item.title
                cached.published_on = item.published_on
                if item.type != sigaa_client.PostType.NEWS:
                    self._save_content(cached, item, synced_at)
            await self._session.flush()
        # A lista pode estar vazia; posts antigos e seus conteúdos são preservados.
        classroom = await self._session.get_one(Classroom, classroom_id)
        classroom.posts_synced_at = synced_at
        await self._session.flush()

    async def save_content(
        self, classroom_id: UUID, news: sigaa_client.News, synced_at: datetime
    ) -> None:
        post = sigaa_client.ClassroomPost.from_news(news)
        cached = await self.get(classroom_id, post.id, for_update=True)
        if cached is None:
            cached = ClassroomPosts(classroom_id=classroom_id, source_id=post.id)
            self._session.add(cached)
        cached.type = post.type
        cached.sigaa_id = post.sigaa_id
        cached.title = post.title
        cached.published_on = post.published_on
        self._save_content(cached, post, synced_at)
        await self._session.flush()

    @staticmethod
    def _save_content(
        cached: ClassroomPosts, post: sigaa_client.ClassroomPost, synced_at: datetime
    ) -> None:
        cached.published_at = post.published_at
        cached.starts_on = post.starts_on
        cached.ends_on = post.ends_on
        cached.starts_at = post.starts_at
        cached.time_label = post.time_label
        cached.url = post.url
        cached.material_kind = post.material_kind
        cached.content = post.content
        cached.attachments = [
            attachment.model_dump(mode="json") for attachment in post.attachments
        ]
        cached.content_synced_at = synced_at


class FrequencyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_summary(
        self, classroom_participant_id: UUID
    ) -> tuple[FrequencySummary, datetime] | None:
        """O resumo da frequência do vínculo e quando foi sincronizado."""
        link = await self._session.get(ClassroomParticipant, classroom_participant_id)
        if link is None or link.frequency_synced_at is None:
            return None
        classroom = await self._session.get_one(Classroom, link.classroom_id)
        summary = FrequencySummary(
            progress=sigaa_client.ClassroomProgress(
                taught=classroom.progress_taught,
                total=classroom.progress_total,
                percentage=classroom.progress_percentage,
            ),
            frequency_status=link.frequency_status,
        )
        return summary, link.frequency_synced_at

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
