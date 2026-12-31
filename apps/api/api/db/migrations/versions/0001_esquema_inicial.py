"""esquema inicial

Revision ID: 0001
Revises:
Create Date: 2026-12-30 21:39:57.626118
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _enum(name: str, *values: str) -> postgresql.ENUM:
    # Criado à parte: `classroom_grade` é usado por duas tabelas.
    return postgresql.ENUM(*values, name=name, create_type=False)


POST_TYPE = _enum("post_type", "news", "topic", "material", "assessment")
MATERIAL_KIND = _enum("material_kind", "file", "link", "action")
USER_LEVEL = _enum(
    "user_level",
    "Graduação",
    "Pós-graduação",
    "Lato Sensu",
    "Stricto Sensu",
    "Mestrado",
    "Doutorado",
)
CLASSROOM_ROLE = _enum("classroom_role", "aluno", "monitor")
CLASSROOM_STATUS = _enum(
    "classroom_status",
    "cursando",
    "trancado",
    "concluido",
    "pending_enrollment",
    "denied",
)
CLASSROOM_GRADE = _enum("classroom_grade", "SS", "MS", "MM", "MI", "II", "SR")
FREQUENCY_STATUS = _enum(
    "frequency_status", "nao_registrada", "parcialmente_registrada", "registrada"
)
TRANSCRIPT_STATUS = _enum("transcript_status", "CUMP", "DISP")
LESSON_STATUS = _enum(
    "lesson_status", "presente", "falta", "nao_registrada", "cancelada"
)
ENUMS = (
    POST_TYPE,
    MATERIAL_KIND,
    USER_LEVEL,
    CLASSROOM_ROLE,
    CLASSROOM_STATUS,
    CLASSROOM_GRADE,
    FREQUENCY_STATUS,
    TRANSCRIPT_STATUS,
    LESSON_STATUS,
)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    for enum in ENUMS:
        enum.create(op.get_bind())
    op.create_table(
        "badges",
        sa.Column("key", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("image_path", sa.String(), nullable=False),
        sa.Column("icon_path", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_table(
        "oauth_authorization_codes",
        sa.Column("salt", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_oauth_authorization_codes_expires_at"),
        "oauth_authorization_codes",
        ["expires_at"],
        unique=False,
    )
    op.create_table(
        "oauth_proofs",
        sa.Column("key_thumbprint", sa.String(), nullable=False),
        sa.Column("jti", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("key_thumbprint", "jti"),
    )
    op.create_index(
        op.f("ix_oauth_proofs_expires_at"), "oauth_proofs", ["expires_at"], unique=False
    )
    op.create_table(
        "restaurant_menus",
        sa.Column("campus", sa.String(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column(
            "breakfast",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "lunch",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "dinner",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("campus", "date", name="uq_restaurant_menu_campus_date"),
    )
    op.create_table(
        "units",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("code", sa.String(), nullable=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_table(
        "courses",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("sigaa_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("shift", sa.String(), nullable=False),
        sa.Column("degree", sa.String(), nullable=True),
        sa.Column("modality", sa.String(), nullable=True),
        sa.Column("unit_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["unit_id"],
            ["units.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("sigaa_id"),
    )
    op.create_index(
        "uq_course_without_sigaa_id",
        "courses",
        ["unit_id", "name"],
        unique=True,
        postgresql_where=sa.text("sigaa_id IS NULL"),
    )
    op.create_table(
        "professors",
        sa.Column("siape", sa.String(), nullable=True),
        sa.Column("person_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("unit_id", sa.Integer(), nullable=True),
        sa.Column("photo", sa.String(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "education",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("interests", sa.Text(), nullable=True),
        sa.Column("lattes", sa.String(), nullable=True),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column(
            "disciplines", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["unit_id"],
            ["units.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("person_id"),
        sa.UniqueConstraint("siape"),
    )
    op.create_index(
        "ix_professors_name_trgm",
        "professors",
        [
            sa.literal_column(
                "regexp_replace(btrim(regexp_replace(normalize(lower(name), NFKD), '[\\u0300-\\u036f]+', '', 'g')), '\\s+', ' ', 'g')"
            ).label("normalized")
        ],
        unique=False,
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
        postgresql_ops={"normalized": "gin_trgm_ops"},
    )
    op.create_table(
        "subjects",
        sa.Column("code", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("hours", sa.SmallInteger(), nullable=True),
        sa.Column("unit_id", sa.Integer(), nullable=True),
        sa.Column(
            "prerequisites",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "corequisites",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "equivalences",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["unit_id"],
            ["units.id"],
        ),
        sa.PrimaryKeyConstraint("code"),
    )
    op.create_index(
        "ix_subjects_prerequisite_codes",
        "subjects",
        [sa.literal_column("jsonb_path_query_array(prerequisites, '$[*][*]')")],
        unique=False,
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
    )
    op.create_index(
        "ix_subjects_search",
        "subjects",
        [
            "code",
            sa.literal_column(
                "regexp_replace(btrim(regexp_replace(normalize(lower(name), NFKD), '[\\u0300-\\u036f]+', '', 'g')), '\\s+', ' ', 'g')"
            ).label("normalized"),
            sa.literal_column("jsonb_path_query_array(equivalences, '$[*][*]')"),
        ],
        unique=False,
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
        postgresql_ops={"code": "gin_trgm_ops", "normalized": "gin_trgm_ops"},
    )
    op.create_table(
        "classrooms",
        sa.Column("sigaa_id", sa.Integer(), nullable=True),
        sa.Column("number", sa.String(), nullable=False),
        sa.Column("semester", sa.String(), nullable=False),
        sa.Column("schedule", sa.String(), nullable=True),
        sa.Column("room", sa.String(), nullable=True),
        sa.Column("vacancies", sa.SmallInteger(), nullable=True),
        sa.Column("occupied", sa.SmallInteger(), nullable=True),
        sa.Column("enrollment_requests", sa.SmallInteger(), nullable=True),
        sa.Column("reenrollment_requests", sa.SmallInteger(), nullable=True),
        sa.Column("subject_code", sa.String(), nullable=False),
        sa.Column("members_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("posts_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("statistics", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("statistics_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "teaching_plan",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("teaching_plan_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("lessons_created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("progress_taught", sa.SmallInteger(), nullable=True),
        sa.Column("progress_total", sa.SmallInteger(), nullable=True),
        sa.Column("progress_percentage", sa.SmallInteger(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["subject_code"],
            ["subjects.code"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "subject_code", "number", "semester", name="uq_classroom_subject_number"
        ),
    )
    op.create_table(
        "curricula",
        sa.Column("course_id", sa.Integer(), nullable=False),
        sa.Column("sigaa_id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(), nullable=False),
        sa.Column("valid_from", sa.String(), nullable=False),
        sa.Column("created_year", sa.SmallInteger(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("shift", sa.String(), nullable=True),
        sa.Column("matrix", sa.String(), nullable=False),
        sa.Column("track", sa.String(), nullable=True),
        sa.Column("total_workload", sa.SmallInteger(), nullable=True),
        sa.Column("required_workload", sa.SmallInteger(), nullable=True),
        sa.Column("optional_min_workload", sa.SmallInteger(), nullable=True),
        sa.Column("complementary_min_workload", sa.SmallInteger(), nullable=True),
        sa.Column("elective_max_workload", sa.SmallInteger(), nullable=True),
        sa.Column("period_max_workload", sa.SmallInteger(), nullable=True),
        sa.Column("period_min_workload", sa.SmallInteger(), nullable=True),
        sa.Column("min_semesters", sa.SmallInteger(), nullable=True),
        sa.Column("avg_semesters", sa.SmallInteger(), nullable=True),
        sa.Column("max_semesters", sa.SmallInteger(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["courses.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("course_id", "sigaa_id", name="uq_curriculum_course_sigaa"),
    )
    op.create_index(
        "ix_curriculum_course_valid_from",
        "curricula",
        ["course_id", "valid_from"],
        unique=False,
    )
    op.create_table(
        "classroom_posts",
        sa.Column("classroom_id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.String(), nullable=False),
        sa.Column("type", POST_TYPE, nullable=False),
        sa.Column("sigaa_id", sa.String(), nullable=True),
        sa.Column("topic_id", sa.String(), nullable=True),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("published_on", sa.Date(), nullable=True),
        sa.Column("published_at", sa.DateTime(), nullable=True),
        sa.Column("starts_on", sa.Date(), nullable=True),
        sa.Column("ends_on", sa.Date(), nullable=True),
        sa.Column("starts_at", sa.DateTime(), nullable=True),
        sa.Column("time_label", sa.String(), nullable=True),
        sa.Column("url", sa.String(), nullable=True),
        sa.Column("material_kind", MATERIAL_KIND, nullable=True),
        sa.Column("content", sa.Text(), nullable=True),
        sa.Column(
            "attachments", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("content_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id", "topic_id"],
            ["classroom_posts.classroom_id", "classroom_posts.source_id"],
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id"], ["classrooms.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "classroom_id", "source_id", name="uq_classroom_post_source"
        ),
    )
    op.create_table(
        "classroom_professors",
        sa.Column("classroom_id", sa.Uuid(), nullable=False),
        sa.Column("professor_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id"], ["classrooms.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["professor_id"], ["professors.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "classroom_id", "professor_id", name="uq_classroom_professor"
        ),
    )
    op.create_index(
        op.f("ix_classroom_professors_professor_id"),
        "classroom_professors",
        ["professor_id"],
        unique=False,
    )
    op.create_table(
        "curriculum_components",
        sa.Column("curriculum_id", sa.Uuid(), nullable=False),
        sa.Column("subject_code", sa.String(), nullable=False),
        sa.Column("period", sa.SmallInteger(), nullable=True),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["curriculum_id"],
            ["curricula.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "curriculum_id",
            "subject_code",
            "kind",
            "period",
            name="uq_curriculum_component",
        ),
    )
    op.create_index(
        "ix_curriculum_component_period",
        "curriculum_components",
        ["curriculum_id", "period"],
        unique=False,
    )
    op.create_table(
        "curriculum_equivalences",
        sa.Column("curriculum_id", sa.Uuid(), nullable=False),
        sa.Column("subject_code", sa.String(), nullable=False),
        sa.Column(
            "equivalences", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["curriculum_id"], ["curricula.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["subject_code"], ["subjects.code"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "curriculum_id", "subject_code", name="uq_curriculum_equivalence"
        ),
    )
    op.create_table(
        "lessons",
        sa.Column("classroom_id", sa.Uuid(), nullable=False),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=True),
        sa.Column("end_time", sa.Time(), nullable=True),
        sa.Column("scheduled", sa.Boolean(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id"], ["classrooms.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "classroom_id",
            "occurred_on",
            "start_time",
            name="uq_lesson",
            postgresql_nulls_not_distinct=True,
        ),
    )
    op.create_table(
        "users",
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("registration", sa.String(), nullable=True),
        sa.Column("old_registration", sa.String(), nullable=True),
        sa.Column("photo", sa.String(), nullable=True),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("course_id", sa.Integer(), nullable=True),
        sa.Column("curriculum_id", sa.Uuid(), nullable=True),
        sa.Column("transcript_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("entry_semester", sa.String(), nullable=True),
        sa.Column("integralization", sa.SmallInteger(), nullable=True),
        sa.Column(
            "workload",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("ira", sa.Double(), nullable=True),
        sa.Column("mp", sa.Double(), nullable=True),
        sa.Column("level", USER_LEVEL, nullable=True),
        sa.Column("status", sa.String(), nullable=True),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("profile_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("classrooms_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("grades_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dashboard_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("settings", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["courses.id"],
        ),
        sa.ForeignKeyConstraint(
            ["curriculum_id"], ["curricula.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("old_registration"),
        sa.UniqueConstraint("registration"),
    )
    op.create_table(
        "classroom_participants",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("classroom_id", sa.Uuid(), nullable=False),
        sa.Column("role", CLASSROOM_ROLE, nullable=False),
        sa.Column("status", CLASSROOM_STATUS, nullable=True),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("grade", CLASSROOM_GRADE, nullable=True),
        sa.Column("front_end_id", sa.String(), nullable=True),
        sa.Column("current", sa.Boolean(), nullable=False),
        sa.Column("member", sa.Boolean(), nullable=False),
        sa.Column("frequency_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("frequency_status", FREQUENCY_STATUS, nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id"], ["classrooms.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "classroom_id", name="uq_classroom_participant"),
    )
    op.create_index(
        op.f("ix_classroom_participants_classroom_id"),
        "classroom_participants",
        ["classroom_id"],
        unique=False,
    )
    op.create_table(
        "oauth_clients",
        sa.Column("client_id", sa.String(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("homepage_url", sa.String(), nullable=True),
        sa.Column("confidential", sa.Boolean(), nullable=False),
        sa.Column(
            "redirect_uris", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("secret_salt", sa.LargeBinary(), nullable=True),
        sa.Column("secret_hash", sa.LargeBinary(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("client_id"),
    )
    op.create_index(
        op.f("ix_oauth_clients_owner_id"), "oauth_clients", ["owner_id"], unique=False
    )
    op.create_table(
        "transcript_approvals",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("subject_code", sa.String(), nullable=False),
        sa.Column("semester", sa.String(), nullable=True),
        sa.Column("hours", sa.Integer(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_transcript_approvals_user_id"),
        "transcript_approvals",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "user_badges",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("badge_key", sa.String(), nullable=False),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["badge_key"],
            ["badges.key"],
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "badge_key"),
    )
    op.create_index(
        op.f("ix_user_badges_source"), "user_badges", ["source"], unique=False
    )
    op.create_table(
        "user_completed_subjects",
        sa.Column("status", TRANSCRIPT_STATUS, nullable=False),
        sa.Column("grade", CLASSROOM_GRADE, nullable=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("subject_code", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["subject_code"], ["subjects.code"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "subject_code"),
    )
    op.create_table(
        "user_data_deletions",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "lesson_attendances",
        sa.Column("classroom_participant_id", sa.Uuid(), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=False),
        sa.Column("status", LESSON_STATUS, nullable=False),
        sa.Column("marked", sa.Boolean(), nullable=False),
        sa.Column("absences", sa.SmallInteger(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["classroom_participant_id"],
            ["classroom_participants.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "classroom_participant_id", "lesson_id", name="uq_lesson_attendance"
        ),
    )
    op.create_index(
        op.f("ix_lesson_attendances_lesson_id"),
        "lesson_attendances",
        ["lesson_id"],
        unique=False,
    )
    op.create_table(
        "oauth_grants",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.String(), nullable=False),
        sa.Column("confidential", sa.Boolean(), nullable=False),
        sa.Column("scopes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("salt", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("key_thumbprint", sa.String(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["client_id"], ["oauth_clients.client_id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_oauth_grants_client_id"), "oauth_grants", ["client_id"], unique=False
    )
    op.create_index(
        op.f("ix_oauth_grants_user_id"), "oauth_grants", ["user_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_oauth_grants_user_id"), table_name="oauth_grants")
    op.drop_index(op.f("ix_oauth_grants_client_id"), table_name="oauth_grants")
    op.drop_table("oauth_grants")
    op.drop_index(
        op.f("ix_lesson_attendances_lesson_id"), table_name="lesson_attendances"
    )
    op.drop_table("lesson_attendances")
    op.drop_table("user_data_deletions")
    op.drop_table("user_completed_subjects")
    op.drop_index(op.f("ix_user_badges_source"), table_name="user_badges")
    op.drop_table("user_badges")
    op.drop_index(
        op.f("ix_transcript_approvals_user_id"), table_name="transcript_approvals"
    )
    op.drop_table("transcript_approvals")
    op.drop_index(op.f("ix_oauth_clients_owner_id"), table_name="oauth_clients")
    op.drop_table("oauth_clients")
    op.drop_index(
        op.f("ix_classroom_participants_classroom_id"),
        table_name="classroom_participants",
    )
    op.drop_table("classroom_participants")
    op.drop_table("users")
    op.drop_table("lessons")
    op.drop_table("curriculum_equivalences")
    op.drop_index("ix_curriculum_component_period", table_name="curriculum_components")
    op.drop_table("curriculum_components")
    op.drop_index(
        op.f("ix_classroom_professors_professor_id"), table_name="classroom_professors"
    )
    op.drop_table("classroom_professors")
    op.drop_table("classroom_posts")
    op.drop_index("ix_curriculum_course_valid_from", table_name="curricula")
    op.drop_table("curricula")
    op.drop_table("classrooms")
    op.drop_index(
        "ix_subjects_search",
        table_name="subjects",
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
        postgresql_ops={"code": "gin_trgm_ops", "normalized": "gin_trgm_ops"},
    )
    op.drop_index(
        "ix_subjects_prerequisite_codes",
        table_name="subjects",
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
    )
    op.drop_table("subjects")
    op.drop_index(
        "ix_professors_name_trgm",
        table_name="professors",
        postgresql_using="gin",
        postgresql_with={"fastupdate": "off"},
        postgresql_ops={"normalized": "gin_trgm_ops"},
    )
    op.drop_table("professors")
    op.drop_index(
        "uq_course_without_sigaa_id",
        table_name="courses",
        postgresql_where=sa.text("sigaa_id IS NULL"),
    )
    op.drop_table("courses")
    op.drop_table("units")
    op.drop_table("restaurant_menus")
    op.drop_index(op.f("ix_oauth_proofs_expires_at"), table_name="oauth_proofs")
    op.drop_table("oauth_proofs")
    op.drop_index(
        op.f("ix_oauth_authorization_codes_expires_at"),
        table_name="oauth_authorization_codes",
    )
    op.drop_table("oauth_authorization_codes")
    op.drop_table("badges")
    for enum in ENUMS:
        enum.drop(op.get_bind())
