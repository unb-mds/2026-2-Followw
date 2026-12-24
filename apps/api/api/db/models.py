import datetime as dt
import uuid
from dataclasses import dataclass
from datetime import datetime

from sigaa_client import (
    FrequencyStatus,
    Grade,
    MaterialKind,
    PostType,
)
from sqlalchemy import (
    ColumnElement,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
    literal_column,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import Mapped, column_property, mapped_column, relationship

from api.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from api.db.enums import (
    ClassroomRole,
    ClassroomStatus,
    CompletedSubjectStatus,
    LessonStatus,
    UserLevel,
)
from api.db.search import lookup_sql

type Requirements = list[list[str]]


class OAuthClient(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "oauth_clients"

    client_id: Mapped[str] = mapped_column(unique=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column()
    description: Mapped[str | None] = mapped_column()
    homepage_url: Mapped[str | None] = mapped_column()
    confidential: Mapped[bool] = mapped_column()
    redirect_uris: Mapped[list[str]] = mapped_column(JSONB)
    secret_salt: Mapped[bytes | None] = mapped_column()
    secret_hash: Mapped[bytes | None] = mapped_column()


class OAuthGrant(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "oauth_grants"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    client_id: Mapped[str] = mapped_column(
        ForeignKey("oauth_clients.client_id", ondelete="CASCADE"), index=True
    )
    confidential: Mapped[bool]
    scopes: Mapped[list[str]] = mapped_column(JSONB)
    salt: Mapped[bytes]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    key_thumbprint: Mapped[str | None]


class OAuthAuthorizationCode(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "oauth_authorization_codes"

    salt: Mapped[bytes]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class OAuthProof(Base):
    __tablename__ = "oauth_proofs"

    key_thumbprint: Mapped[str] = mapped_column(primary_key=True)
    jti: Mapped[str] = mapped_column(primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


def _enum(enum: type, name: str) -> SAEnum:
    return SAEnum(enum, name=name, values_callable=lambda e: [m.value for m in e])


class Unit(Base, TimestampMixin):
    """Unidade acadêmica: o `id` é o do SIGAA e o `code` a sigla (ex.: FCTE)."""

    __tablename__ = "units"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    code: Mapped[str | None] = mapped_column(unique=True)
    name: Mapped[str] = mapped_column()


class Course(Base, TimestampMixin):
    """Curso de uma unidade; `sigaa_id` é nulo nos criados pelo sync, fora da lista do SIGAA."""

    __tablename__ = "courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    sigaa_id: Mapped[int | None] = mapped_column(unique=True)
    name: Mapped[str] = mapped_column()
    shift: Mapped[str] = mapped_column()
    degree: Mapped[str | None] = mapped_column()
    modality: Mapped[str | None] = mapped_column()
    unit_id: Mapped[int] = mapped_column(ForeignKey("units.id"))

    unit: Mapped[Unit] = relationship(lazy="joined")


# Um só curso criado pelo sync por nome e unidade, mesmo com dois syncs ao mesmo tempo.
COURSE_WITHOUT_SIGAA_ID = Course.sigaa_id.is_(None)
Index(
    "uq_course_without_sigaa_id",
    Course.unit_id,
    Course.name,
    unique=True,
    postgresql_where=COURSE_WITHOUT_SIGAA_ID,
)


class Curriculum(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "curricula"
    __table_args__ = (
        UniqueConstraint("course_id", "sigaa_id", name="uq_curriculum_course_sigaa"),
        Index("ix_curriculum_course_valid_from", "course_id", "valid_from"),
    )

    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"))
    sigaa_id: Mapped[int] = mapped_column()
    code: Mapped[str] = mapped_column()
    valid_from: Mapped[str] = mapped_column()
    created_year: Mapped[int] = mapped_column(SmallInteger)
    active: Mapped[bool] = mapped_column()
    shift: Mapped[str | None] = mapped_column()
    matrix: Mapped[str] = mapped_column()
    track: Mapped[str | None] = mapped_column()
    # Horas e semestres lidos da estrutura curricular.
    total_workload: Mapped[int | None] = mapped_column(SmallInteger)
    required_workload: Mapped[int | None] = mapped_column(SmallInteger)
    optional_min_workload: Mapped[int | None] = mapped_column(SmallInteger)
    complementary_min_workload: Mapped[int | None] = mapped_column(SmallInteger)
    elective_max_workload: Mapped[int | None] = mapped_column(SmallInteger)
    period_max_workload: Mapped[int | None] = mapped_column(SmallInteger)
    period_min_workload: Mapped[int | None] = mapped_column(SmallInteger)
    min_semesters: Mapped[int | None] = mapped_column(SmallInteger)
    avg_semesters: Mapped[int | None] = mapped_column(SmallInteger)
    max_semesters: Mapped[int | None] = mapped_column(SmallInteger)

    course: Mapped[Course] = relationship()

    @property
    def mandatory_hours(self) -> int | None:
        # Em algumas matrizes o subtotal do cabeçalho diverge da lista de obrigatórias.
        total, optional, extra = (
            self.total_workload,
            self.optional_min_workload,
            self.complementary_min_workload,
        )
        if (
            total is not None
            and optional is not None
            and extra is not None
            and total >= optional + extra
        ):
            return total - optional - extra
        return self.required_workload


class CurriculumComponent(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "curriculum_components"
    __table_args__ = (
        UniqueConstraint(
            "curriculum_id",
            "subject_code",
            "kind",
            "period",
            name="uq_curriculum_component",
        ),
        Index("ix_curriculum_component_period", "curriculum_id", "period"),
    )

    curriculum_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("curricula.id"))
    subject_code: Mapped[str] = mapped_column()
    period: Mapped[int | None] = mapped_column(SmallInteger)
    kind: Mapped[str] = mapped_column()


class CurriculumEquivalence(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "curriculum_equivalences"
    __table_args__ = (
        UniqueConstraint(
            "curriculum_id",
            "subject_code",
            name="uq_curriculum_equivalence",
        ),
    )

    curriculum_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("curricula.id", ondelete="CASCADE")
    )
    subject_code: Mapped[str] = mapped_column(
        ForeignKey("subjects.code", ondelete="CASCADE")
    )
    # Expressão em OU de Es, no mesmo formato de `Subject.equivalences`.
    equivalences: Mapped[Requirements] = mapped_column(JSONB)


class User(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "users"

    name: Mapped[str] = mapped_column()
    registration: Mapped[str | None] = mapped_column(unique=True)
    # Quem troca de curso segue logando no CAS com a matrícula antiga.
    old_registration: Mapped[str | None] = mapped_column(unique=True)
    photo: Mapped[str | None] = mapped_column()
    email: Mapped[str | None] = mapped_column()
    bio: Mapped[str | None] = mapped_column(Text)
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id"))
    # Matriz oficial identificada pelo código e vigência do histórico.
    curriculum_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("curricula.id", ondelete="SET NULL")
    )
    # Última sincronização válida do histórico do vínculo atual.
    transcript_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    entry_semester: Mapped[str | None] = mapped_column()
    integralization: Mapped[int | None] = mapped_column(SmallInteger)
    workload: Mapped[dict[str, int] | None] = mapped_column(JSONB(none_as_null=True))
    ira: Mapped[float | None] = mapped_column()
    mp: Mapped[float | None] = mapped_column()
    level: Mapped[UserLevel | None] = mapped_column(_enum(UserLevel, "user_level"))
    status: Mapped[str | None] = mapped_column()
    registered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    profile_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    classrooms_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    # Do relatório com as menções de todos os semestres; zera com turma nova na lista.
    grades_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Última leitura da home do SIGAA, que aponta as turmas com posts novos.
    dashboard_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    settings: Mapped[dict[str, object]] = mapped_column(JSONB, default=dict)

    course: Mapped[Course | None] = relationship(lazy="joined")
    curriculum: Mapped[Curriculum | None] = relationship(lazy="joined")
    classroom_links: Mapped[list[ClassroomParticipant]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class DeletionFeedback(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "deletion_feedback"

    reason: Mapped[str | None]
    comment: Mapped[str | None]


class UserDataDeletion(Base):
    __tablename__ = "user_data_deletions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Badge(Base, TimestampMixin):
    """Emblema do catálogo, cadastrado à mão; carta e ícone ficam no CDN."""

    __tablename__ = "badges"

    key: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column()
    description: Mapped[str] = mapped_column(Text)
    image_path: Mapped[str] = mapped_column()
    icon_path: Mapped[str] = mapped_column()
    color: Mapped[str | None] = mapped_column(default=None)


class UserBadge(Base, TimestampMixin):
    """Emblema resgatado; `source` diz de onde veio (ex.: `wrapped-2026`)."""

    __tablename__ = "user_badges"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    badge_key: Mapped[str] = mapped_column(ForeignKey("badges.key"), primary_key=True)
    source: Mapped[str] = mapped_column(index=True)

    badge: Mapped[Badge] = relationship(lazy="joined")


class Professor(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Docente do catálogo (pelo `siape`) ou, sem ele, visto só numa turma."""

    __tablename__ = "professors"

    siape: Mapped[str | None] = mapped_column(unique=True)
    # `idPessoa` do SIGAA: único identificador dos docentes na lista de participantes.
    person_id: Mapped[int | None] = mapped_column(unique=True)
    name: Mapped[str] = mapped_column()
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("units.id"))
    photo: Mapped[str | None] = mapped_column()
    description: Mapped[str | None] = mapped_column(Text)
    education: Mapped[list[dict[str, object]] | None] = mapped_column(
        JSONB(none_as_null=True)
    )
    interests: Mapped[str | None] = mapped_column(Text)
    lattes: Mapped[str | None] = mapped_column()
    email: Mapped[str | None] = mapped_column()
    disciplines: Mapped[list[dict[str, object]]] = mapped_column(JSONB, default=list)

    unit: Mapped[Unit | None] = relationship(lazy="joined")


class Subject(Base, TimestampMixin):
    __tablename__ = "subjects"

    code: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column()
    hours: Mapped[int | None] = mapped_column(SmallInteger)
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("units.id"))
    # Expressões em OU de Es: `[["A", "B"], ["C"]]` é `(A E B) OU C`.
    prerequisites: Mapped[Requirements | None] = mapped_column(JSONB(none_as_null=True))
    corequisites: Mapped[Requirements | None] = mapped_column(JSONB(none_as_null=True))
    equivalences: Mapped[Requirements | None] = mapped_column(JSONB(none_as_null=True))

    unit: Mapped[Unit | None] = relationship(lazy="joined")
    classrooms: Mapped[list[Classroom]] = relationship(back_populates="subject")

    @hybrid_property
    def equivalent_codes(self) -> list[str]:
        """Os códigos citados nas equivalências: `[["A", "B"], ["C"]]` -> `A, B, C`."""
        return [code for term in self.equivalences or [] for code in term]

    @equivalent_codes.inplace.expression
    @classmethod
    def _equivalent_codes_expression(cls) -> ColumnElement[list[str]]:
        return func.jsonb_path_query_array(
            cls.equivalences, literal_column("'$[*][*]'"), type_=JSONB
        )


Index(
    "ix_subjects_search",
    Subject.code,
    lookup_sql(Subject.name).label("normalized"),
    Subject.equivalent_codes,
    postgresql_using="gin",
    postgresql_with={"fastupdate": "off"},
    postgresql_ops={"code": "gin_trgm_ops", "normalized": "gin_trgm_ops"},
)
Professor.__table__.append_constraint(
    Index(
        "ix_professors_name_trgm",
        lookup_sql(Professor.name).label("normalized"),
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
        postgresql_ops={"normalized": "gin_trgm_ops"},
    )
)


class TranscriptApproval(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Uma linha APR do histórico, inclusive atividades repetíveis sem turma."""

    __tablename__ = "transcript_approvals"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    subject_code: Mapped[str]
    semester: Mapped[str | None]
    hours: Mapped[int | None]


class UserCompletedSubject(Base, TimestampMixin):
    """Componente com situação CUMP ou DISP no histórico acadêmico."""

    __tablename__ = "user_completed_subjects"

    status: Mapped[CompletedSubjectStatus] = mapped_column(
        _enum(CompletedSubjectStatus, "transcript_status")
    )
    grade: Mapped[Grade | None] = mapped_column(_enum(Grade, "classroom_grade"))

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    subject_code: Mapped[str] = mapped_column(
        ForeignKey("subjects.code", ondelete="CASCADE"), primary_key=True
    )


class Classroom(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "classrooms"
    __table_args__ = (
        UniqueConstraint(
            "subject_code", "number", "semester", name="uq_classroom_subject_number"
        ),
    )

    sigaa_id: Mapped[int | None] = mapped_column()
    number: Mapped[str] = mapped_column()
    semester: Mapped[str] = mapped_column()
    schedule: Mapped[str | None] = mapped_column()
    room: Mapped[str | None] = mapped_column()
    # Vagas e ocupação vêm da busca pública, pelo seed.
    vacancies: Mapped[int | None] = mapped_column(SmallInteger)
    occupied: Mapped[int | None] = mapped_column(SmallInteger)
    enrollment_requests: Mapped[int | None] = mapped_column(SmallInteger)
    reenrollment_requests: Mapped[int | None] = mapped_column(SmallInteger)
    subject_code: Mapped[str] = mapped_column(ForeignKey("subjects.code"))
    members_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    posts_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    statistics: Mapped[list[dict[str, object]] | None] = mapped_column(
        JSONB, deferred=True
    )
    statistics_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    # Sem plano no SIGAA é SQL NULL, não JSON `null`.
    teaching_plan: Mapped[dict[str, object] | None] = mapped_column(
        JSONB(none_as_null=True), deferred=True
    )
    has_teaching_plan: Mapped[bool] = column_property(teaching_plan.column.is_not(None))
    teaching_plan_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    # As aulas pelo horário e calendário são criadas uma vez, no sync de um aluno.
    lessons_created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "Andamento das Aulas", lido na frequência de qualquer aluno da turma.
    progress_taught: Mapped[int | None] = mapped_column(SmallInteger)
    progress_total: Mapped[int | None] = mapped_column(SmallInteger)
    progress_percentage: Mapped[int | None] = mapped_column(SmallInteger)

    subject: Mapped[Subject] = relationship(back_populates="classrooms")
    # Gravados por `save_classroom_professors`, do seed ou da lista de participantes.
    professors: Mapped[list[Professor]] = relationship(
        secondary="classroom_professors",
        viewonly=True,
        lazy="selectin",
        order_by=Professor.name,
    )
    participant_links: Mapped[list[ClassroomParticipant]] = relationship(
        back_populates="classroom", cascade="all, delete-orphan"
    )


class ClassroomProfessor(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "classroom_professors"
    __table_args__ = (
        UniqueConstraint("classroom_id", "professor_id", name="uq_classroom_professor"),
    )

    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classrooms.id", ondelete="CASCADE")
    )
    professor_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("professors.id", ondelete="CASCADE"), index=True
    )


class ClassroomParticipant(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "classroom_participants"
    __table_args__ = (
        UniqueConstraint("user_id", "classroom_id", name="uq_classroom_participant"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classrooms.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[ClassroomRole] = mapped_column(_enum(ClassroomRole, "classroom_role"))
    status: Mapped[ClassroomStatus | None] = mapped_column(
        _enum(ClassroomStatus, "classroom_status")
    )
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    grade: Mapped[Grade | None] = mapped_column(_enum(Grade, "classroom_grade"))
    # `frontEndIdTurma` visto pelo próprio usuário: só existe nos vínculos que
    # vieram da lista de turmas dele, não da lista de participantes.
    front_end_id: Mapped[str | None] = mapped_column()
    current: Mapped[bool] = mapped_column(default=False)
    # Aparece na lista de participantes da turma.
    member: Mapped[bool] = mapped_column(default=False)
    # O resumo da tela de frequência do SIGAA; as aulas ficam em `lesson_attendances`.
    frequency_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    frequency_status: Mapped[FrequencyStatus | None] = mapped_column(
        _enum(FrequencyStatus, "frequency_status")
    )

    user: Mapped[User] = relationship(back_populates="classroom_links")
    classroom: Mapped[Classroom] = relationship(back_populates="participant_links")


@dataclass(frozen=True)
class OwnLink:
    """Um vínculo da lista de turmas do próprio usuário: o SIGAA abre a turma pelo `front_end_id`."""

    row: ClassroomParticipant
    front_end_id: str

    @classmethod
    def of(cls, row: ClassroomParticipant) -> OwnLink:
        assert row.front_end_id is not None, "vínculo fora da lista do usuário"
        return cls(row, row.front_end_id)


class Lesson(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Uma aula da turma, prevista pelo horário e calendário ou publicada pelo SIGAA."""

    __tablename__ = "lessons"
    __table_args__ = (
        # Uma só aula sem horário por dia.
        UniqueConstraint(
            "classroom_id",
            "occurred_on",
            "start_time",
            name="uq_lesson",
            postgresql_nulls_not_distinct=True,
        ),
    )

    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classrooms.id", ondelete="CASCADE")
    )
    occurred_on: Mapped[dt.date] = mapped_column()
    # Horário de Brasília; vazio só na aula que o SIGAA publicou numa turma sem horário.
    start_time: Mapped[dt.time | None] = mapped_column()
    end_time: Mapped[dt.time | None] = mapped_column()
    # Está no plano; as demais o SIGAA publicou fora dele (ex.: reposição).
    scheduled: Mapped[bool] = mapped_column()


class LessonAttendance(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A situação do aluno na aula: a chamada do SIGAA ou, sem ela, a que ele marcou."""

    __tablename__ = "lesson_attendances"
    __table_args__ = (
        UniqueConstraint(
            "classroom_participant_id", "lesson_id", name="uq_lesson_attendance"
        ),
    )

    classroom_participant_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classroom_participants.id", ondelete="CASCADE")
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("lessons.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[LessonStatus] = mapped_column(_enum(LessonStatus, "lesson_status"))
    marked: Mapped[bool] = mapped_column()
    # Horas-aula de falta pela chamada do SIGAA; a falta marcada conta a aula toda.
    absences: Mapped[int | None] = mapped_column(SmallInteger)


class ClassroomPosts(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "classroom_posts"
    __table_args__ = (
        UniqueConstraint("classroom_id", "source_id", name="uq_classroom_post_source"),
        ForeignKeyConstraint(
            ["classroom_id", "topic_id"],
            ["classroom_posts.classroom_id", "classroom_posts.source_id"],
        ),
    )

    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classrooms.id", ondelete="CASCADE")
    )
    source_id: Mapped[str] = mapped_column()
    type: Mapped[PostType] = mapped_column(_enum(PostType, "post_type"))
    sigaa_id: Mapped[str | None] = mapped_column()
    topic_id: Mapped[str | None] = mapped_column()
    title: Mapped[str] = mapped_column()
    published_on: Mapped[dt.date | None] = mapped_column()
    published_at: Mapped[datetime | None] = mapped_column()
    starts_on: Mapped[dt.date | None] = mapped_column()
    ends_on: Mapped[dt.date | None] = mapped_column()
    starts_at: Mapped[datetime | None] = mapped_column()
    time_label: Mapped[str | None] = mapped_column()
    url: Mapped[str | None] = mapped_column()
    material_kind: Mapped[MaterialKind | None] = mapped_column(
        _enum(MaterialKind, "material_kind")
    )
    content: Mapped[str | None] = mapped_column(Text)
    attachments: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list)
    content_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RestaurantMenu(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "restaurant_menus"
    __table_args__ = (
        UniqueConstraint("campus", "date", name="uq_restaurant_menu_campus_date"),
    )

    campus: Mapped[str] = mapped_column()
    date: Mapped[dt.date] = mapped_column()
    # Refeição sem cardápio é SQL NULL, não JSON `null`.
    breakfast: Mapped[list[dict[str, object]] | None] = mapped_column(
        JSONB(none_as_null=True)
    )
    lunch: Mapped[list[dict[str, object]] | None] = mapped_column(
        JSONB(none_as_null=True)
    )
    dinner: Mapped[list[dict[str, object]] | None] = mapped_column(
        JSONB(none_as_null=True)
    )
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


PREREQUISITE_CODES = func.jsonb_path_query_array(
    Subject.prerequisites, literal_column("'$[*][*]'"), type_=JSONB
)
Index(
    "ix_subjects_prerequisite_codes",
    PREREQUISITE_CODES,
    postgresql_using="gin",
    postgresql_with={"fastupdate": "off"},
)
