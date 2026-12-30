import enum
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from functools import cached_property
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    computed_field,
)

SIAPE_PATTERN = r"^[0-9]{1,7}$"
Siape = Annotated[str, StringConstraints(pattern=SIAPE_PATTERN)]


class InstitutionalEvaluation(BaseModel):
    model_config = ConfigDict(frozen=True)

    sigaa_id: int
    semester: str
    title: str
    respondent_profile: str | None
    distance_learning: bool
    response_starts_on: date
    response_ends_on: date
    answered: bool = False


class InstitutionalEvaluationChoice(BaseModel):
    model_config = ConfigDict(frozen=True)

    value: str
    label: str


class InstitutionalEvaluationQuestion(BaseModel):
    model_config = ConfigDict(frozen=True)

    prompt: str
    field: str
    choices: tuple[InstitutionalEvaluationChoice, ...]
    answer: str | None


class InstitutionalEvaluationTarget(BaseModel):
    model_config = ConfigDict(frozen=True)

    classroom_sigaa_id: int
    classroom_label: str
    instructor: str
    questions: tuple[InstitutionalEvaluationQuestion, ...]


class InstitutionalEvaluationComment(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: str
    field: str
    text: str | None
    instructor_field: str | None
    instructor_answer: str | None
    instructor_choices: tuple[InstitutionalEvaluationChoice, ...] = ()


class InstitutionalQuestionnaire(BaseModel):
    model_config = ConfigDict(frozen=True)

    evaluation: InstitutionalEvaluation
    instructions: str | None
    targets: tuple[InstitutionalEvaluationTarget, ...]
    comments: tuple[InstitutionalEvaluationComment, ...]


class InternshipSummary(BaseModel):
    model_config = ConfigDict(frozen=True)

    reference: str
    sigaa_id: int | None = None
    title: str
    vacancies: int
    stipend: Decimal | None
    published_until: datetime


class InternshipTransportAllowance(BaseModel):
    model_config = ConfigDict(frozen=True)

    amount: Decimal
    period: str


class InternshipAttachment(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    url: str


class InternshipGrantor(BaseModel):
    model_config = ConfigDict(frozen=True)

    agreement_type: str
    cnpj: str
    name: str
    responsibles: tuple[str, ...]


class InternshipCourse(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    unit: str
    degree: str


class Internship(BaseModel):
    model_config = ConfigDict(frozen=True)

    sigaa_id: int | None = None
    title: str
    vacancies: int
    stipend: Decimal | None
    transport_allowance: InternshipTransportAllowance | None
    published_from: datetime
    published_until: datetime
    sigaa_enrollment: bool
    attachment: InternshipAttachment | None
    grantor: InternshipGrantor
    courses: tuple[InternshipCourse, ...]
    description: str | None


class PublicCourse(BaseModel):
    """Curso de graduação da lista pública; `unit_code` é o código do cabeçalho do grupo."""

    model_config = ConfigDict(frozen=True)

    sigaa_id: int = Field(gt=0)
    name: str = Field(min_length=1)
    degree: str | None = None
    shift: str | None = None
    modality: str | None = None
    unit_code: str = Field(min_length=1)


class CurriculumSummary(BaseModel):
    model_config = ConfigDict(frozen=True)

    sigaa_id: int = Field(gt=0)
    course_sigaa_id: int = Field(gt=0)
    code: str = Field(min_length=1)
    created_year: int = Field(ge=1900)
    active: bool
    shift: Literal["D", "N"] | None = None


class CurriculumPeriod(BaseModel):
    model_config = ConfigDict(frozen=True)

    period: int = Field(gt=0)
    required: tuple[str, ...]


class Curriculum(CurriculumSummary):
    valid_from: str = Field(pattern=r"^[0-9]{4}\.[0-9]$")
    matrix: str = Field(min_length=1)
    # Trilha ou habilitação da matriz; None quando não tem.
    track: str | None = None
    # Cargas horárias em horas e prazos em semestres; None quando o SIGAA omite.
    total_workload: int | None = Field(default=None, ge=0)
    required_workload: int | None = Field(default=None, ge=0)
    optional_min_workload: int | None = Field(default=None, ge=0)
    complementary_min_workload: int | None = Field(default=None, ge=0)
    elective_max_workload: int | None = Field(default=None, ge=0)
    period_max_workload: int | None = Field(default=None, ge=0)
    period_min_workload: int | None = Field(default=None, ge=0)
    min_semesters: int | None = Field(default=None, gt=0)
    avg_semesters: int | None = Field(default=None, gt=0)
    max_semesters: int | None = Field(default=None, gt=0)
    required_by_period: tuple[CurriculumPeriod, ...]
    optional: tuple[str, ...]
    complementary: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class MaterialFile:
    """Arquivo aberto: `content` só pode ser lido dentro do contexto do download."""

    content: AsyncIterator[bytes]
    filename: str
    content_type: str


class Credentials(BaseModel):
    model_config = ConfigDict(frozen=True)

    registration: str
    password: SecretStr
    # qual vínculo abrir, em contas com mais de um
    link: str | None = None


class AcademicLink(BaseModel):
    """Um vínculo oferecido pelo SIGAA a quem tem mais de um."""

    id: str
    kind: str
    registration: str | None
    description: str
    active: bool
    path: str = Field(exclude=True)


class UserLevel(str, enum.Enum):
    GRADUACAO = "Graduação"
    POS_GRADUACAO = "Pós-graduação"
    LATO_SENSU = "Lato Sensu"
    STRICTO_SENSU = "Stricto Sensu"
    MESTRADO = "Mestrado"
    DOUTORADO = "Doutorado"


class CourseShift(str, enum.Enum):
    DIURNO = "DIURNO"
    NOTURNO = "NOTURNO"


class RestaurantStatementEntry(BaseModel):
    model_config = ConfigDict(frozen=True)

    occurred_at: datetime
    description: str
    amount: Decimal


class RestaurantStatement(BaseModel):
    model_config = ConfigDict(frozen=True)

    balance: Decimal
    group: Literal[1, 2, 3, 4] | None = None
    entries: tuple[RestaurantStatementEntry, ...] = ()


class RestaurantCredentials(BaseModel):
    model_config = ConfigDict(frozen=True)

    token: str
    valid_until: date


class CurriculumWorkload(BaseModel):
    """Carga horária do currículo e o que falta integralizar, em horas."""

    model_config = ConfigDict(frozen=True)

    total: int
    pending_mandatory: int
    pending_optional: int
    pending_complementary: int


class UserProfile(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    registration: str
    photo: str | None
    photo_absence_confirmed: bool = False
    email: str | None = None
    bio: str | None
    unit: str | None
    course: str | None
    program: str | None = None
    degree: str | None
    modality: str | None = None
    shift: CourseShift | None
    entry_semester: str | None
    integralization: int | None
    workload: CurriculumWorkload | None
    ira: float | None
    mp: float | None
    level: UserLevel
    # `active`, `canceled`, `finished` ou o nome que o SIGAA mostrar.
    status: str | None = None


class ClassroomRole(str, enum.Enum):
    ALUNO = "aluno"
    PROFESSOR = "professor"
    MONITOR = "monitor"


class Subject(BaseModel):
    """Componente curricular."""

    model_config = ConfigDict(frozen=True)

    code: str | None = None
    sigaa_id: int | None = None
    name: str
    hours: int | None = None
    unit: str | None = None


class SpecificEquivalence(BaseModel):
    """Equivalência específica de um componente para uma matriz/currículo."""

    model_config = ConfigDict(frozen=True)

    equivalences: str
    matrix: str
    curriculum_code: str
    curriculum_valid_from: str | None = None
    start_semester: str | None = None
    end_semester: str | None = None


class SubjectDetails(Subject):
    """Componente com os requisitos do SIGAA, como `( ( CIC0004 ) OU ( CIC0088 ) )`."""

    prerequisites: str | None = None
    corequisites: str | None = None
    equivalences: str | None = None
    specific_equivalences: tuple[SpecificEquivalence, ...] = ()


class Classroom(BaseModel):
    """Turma, nos campos da tabela `classrooms`.

    `id` é o `frontEndIdTurma` do SIGAA — o único identificador presente tanto
    nas turmas do semestre quanto no histórico. `sigaa_id` é o id numérico
    interno, que só o portal do semestre expõe. `current` marca as turmas que o
    portal lista como atuais.
    """

    model_config = ConfigDict(frozen=True)

    id: str
    sigaa_id: int | None = None
    number: str
    semester: str
    schedule: str | None = None
    room: str | None = None
    current: bool = False
    subject: Subject


class Grade(str, enum.Enum):
    SS = "SS"
    MS = "MS"
    MM = "MM"
    MI = "MI"
    II = "II"
    SR = "SR"

    @property
    def approved(self) -> bool:
        return self in (Grade.SS, Grade.MS, Grade.MM)


class TranscriptStatus(str, enum.Enum):
    """Situações da legenda de "Componentes Curriculares Cursados/Cursando"."""

    APR = "APR"
    CANC = "CANC"
    CUMP = "CUMP"
    DISP = "DISP"
    ESP = "ESP"
    MATR = "MATR"
    REP = "REP"
    REPF = "REPF"
    REPMF = "REPMF"
    TRANC = "TRANC"


class TranscriptComponent(BaseModel):
    model_config = ConfigDict(frozen=True)
    code: str
    status: TranscriptStatus
    hours: int | None = Field(default=None, ge=0)
    grade: Grade | None = None
    semester: str | None = None
    classroom_number: str | None = None


class Transcript(BaseModel):
    model_config = ConfigDict(frozen=True)
    curriculum_code: str
    valid_from: str | None
    components: tuple[TranscriptComponent, ...]


class TeachingPlanScheduleEntry(BaseModel):
    model_config = ConfigDict(frozen=True)

    start_date: date
    end_date: date
    description: str | None


class TeachingPlanAssessment(BaseModel):
    model_config = ConfigDict(frozen=True)

    date: date
    description: str | None


class TeachingPlanReference(BaseModel):
    model_config = ConfigDict(frozen=True)

    material_type: str | None
    description: str | None


class ClassroomTeachingPlan(BaseModel):
    model_config = ConfigDict(frozen=True)

    methodology: str | None
    assessment_procedures: str | None
    office_hours: str | None
    schedule: tuple[TeachingPlanScheduleEntry, ...]
    assessments: tuple[TeachingPlanAssessment, ...]
    basic_references: tuple[TeachingPlanReference, ...]
    complementary_references: tuple[TeachingPlanReference, ...]


class ClassroomGrade(BaseModel):
    """O relatório de notas identifica a disciplina pelo código e semestre."""

    model_config = ConfigDict(frozen=True)

    subject_code: str
    semester: str
    grade: Grade | None = None
    conflicting_grades: frozenset[Grade | None] = frozenset()


class ClassroomMember(BaseModel):
    """Participante de uma turma, nos campos da tabela `users` que a tela expõe."""

    model_config = ConfigDict(frozen=True)

    name: str
    role: ClassroomRole
    registration: str | None = None
    photo: str | None = None
    email: str | None = None
    course: str | None = None
    unit: str | None = None
    person_id: int | None = None


class ClassroomMembersWithoutFaculty(list[ClassroomMember]):
    """Discentes conferidos, mas o SIGAA omitiu a seção de docentes."""


class AttendanceStatus(str, enum.Enum):
    PRESENTE = "presente"
    FALTA = "falta"
    NAO_REGISTRADA = "nao_registrada"


class FrequencyStatus(str, enum.Enum):
    """Quanto das entradas publicadas o docente já registrou."""

    NAO_REGISTRADA = "nao_registrada"
    PARCIALMENTE_REGISTRADA = "parcialmente_registrada"
    REGISTRADA = "registrada"


class AttendanceEntry(BaseModel):
    """Uma aula do mapa de frequências. `absences` é 0 fora da situação de falta."""

    model_config = ConfigDict(frozen=True)

    occurred_on: date
    status: AttendanceStatus
    absences: int = 0


class AttendanceSummary(BaseModel):
    """Contagens das entradas publicadas, sem presumir duração de cada aula."""

    model_config = ConfigDict(frozen=True)

    total_entries: int
    recorded_entries: int
    unrecorded_entries: int
    absence_entries: int
    total_absences: int


class ClassroomAttendance(BaseModel):
    """Mapa de frequências da turma, com os totais que o próprio SIGAA calcula.

    Totais e porcentagens são os valores exibidos pelo SIGAA; eles podem
    incluir aulas ainda não registradas. Turmas de pós-graduação exibem
    apenas `absences` e `max_absences`. `summary` conta apenas as entradas
    publicadas, sem confundir quantidade de datas com carga horária.
    """

    model_config = ConfigDict(frozen=True)

    entries: tuple[AttendanceEntry, ...] = ()
    attended: int | None = None
    registered: int | None = None
    registered_percentage: int | None = None
    total: int | None = None
    total_percentage: int | None = None
    absences: int | None = None
    max_absences: int | None = None

    @computed_field
    @cached_property
    def summary(self) -> AttendanceSummary:
        unrecorded = sum(
            entry.status == AttendanceStatus.NAO_REGISTRADA for entry in self.entries
        )
        absent = [
            entry for entry in self.entries if entry.status == AttendanceStatus.FALTA
        ]
        return AttendanceSummary(
            total_entries=len(self.entries),
            recorded_entries=len(self.entries) - unrecorded,
            unrecorded_entries=unrecorded,
            absence_entries=len(absent),
            total_absences=sum(entry.absences for entry in absent),
        )


class StudentSituation(str, enum.Enum):
    """As situações do gráfico "Situação dos Discentes", na ordem da legenda."""

    APROVADO = "aprovado"
    REPROVADO = "reprovado"
    REPROVADO_POR_FALTAS = "reprovado_por_faltas"
    REPROVADO_POR_MEDIA_E_POR_FALTAS = "reprovado_por_media_e_por_faltas"
    APROVADO_POR_NOTA = "aprovado_por_nota"
    REPROVADO_POR_NOTA = "reprovado_por_nota"
    REPROVADO_POR_NOTA_E_FALTAS = "reprovado_por_nota_e_faltas"
    TRANCADO = "trancado"
    MATRICULADO = "matriculado"


class StatisticsShare(BaseModel):
    """Percentual dos alunos por situação; a soma pode diferir de 100 por arredondamento."""

    model_config = ConfigDict(frozen=True)

    situation: StudentSituation
    percentage: float


class ClassroomProgress(BaseModel):
    """O "Andamento das Aulas" da turma virtual: quanto da CH já foi ministrada."""

    model_config = ConfigDict(frozen=True)

    taught: int
    total: int
    percentage: int


class ClassroomFrequency(BaseModel):
    """A tela de frequência da turma virtual.

    `frequency` é `None` quando o docente não lançou frequência — nesse caso o
    SIGAA ainda mostra totais na tela, mas eles são fictícios (100% de presença
    em toda a carga horária), então não são devolvidos.
    """

    model_config = ConfigDict(frozen=True)

    progress: ClassroomProgress | None
    frequency: ClassroomAttendance | None = None

    @computed_field
    @property
    def frequency_status(self) -> FrequencyStatus:
        if self.frequency is None or self.frequency.summary.recorded_entries == 0:
            return FrequencyStatus.NAO_REGISTRADA
        if self.frequency.summary.unrecorded_entries:
            return FrequencyStatus.PARCIALMENTE_REGISTRADA
        return FrequencyStatus.REGISTRADA


class TeachingLevel(str, enum.Enum):
    """Nível de ensino do filtro da busca pública — o valor é o código do SIGAA."""

    FORMACAO_COMPLEMENTAR = "F"
    GRADUACAO = "G"
    LATO_SENSU = "L"
    RESIDENCIA = "R"
    STRICTO_SENSU = "S"
    MESTRADO = "E"
    DOUTORADO = "D"


class Unit(BaseModel):
    """Unidade acadêmica ofertante — o filtro obrigatório da busca pública."""

    model_config = ConfigDict(frozen=True)

    id: int
    name: str


class Professor(BaseModel):
    model_config = ConfigDict(frozen=True)

    siape: Siape
    name: str
    unit: Unit
    photo: str | None = None
    url: str


class ProfessorDiscipline(BaseModel):
    model_config = ConfigDict(frozen=True)

    semester: str
    code: str
    occurrences: int


class ProfessorDegree(BaseModel):
    model_config = ConfigDict(frozen=True)

    level: str
    start_year: str | None = None
    end_year: str | None = None
    course: str | None = None
    institution: str | None = None


class ProfessorProfile(Professor):
    description: str | None = None
    education: tuple[ProfessorDegree, ...] = ()
    interests: str | None = None
    lattes: str | None = None
    email: str | None = None
    disciplines: tuple[ProfessorDiscipline, ...] = ()


SubjectLevel = Literal[
    TeachingLevel.FORMACAO_COMPLEMENTAR,
    TeachingLevel.GRADUACAO,
    TeachingLevel.LATO_SENSU,
    TeachingLevel.RESIDENCIA,
    TeachingLevel.STRICTO_SENSU,
]


class SubjectType(str, enum.Enum):
    DISCIPLINA = "DISCIPLINA"
    ATIVIDADE = "ATIVIDADE"
    BLOCO = "BLOCO"
    MODULO = "MÓDULO"


class PublicSubject(Subject):
    sigaa_id: int
    code: str
    level: SubjectLevel
    type: SubjectType


class SubjectSearchMessage(BaseModel):
    model_config = ConfigDict(frozen=True)

    code: Literal["result_limit_exceeded", "no_results"]
    severity: Literal["warning", "info"]
    text: str


class SubjectSearchResult(BaseModel):
    model_config = ConfigDict(frozen=True)

    items: tuple[PublicSubject, ...] = ()
    messages: tuple[SubjectSearchMessage, ...] = ()
    truncated: bool = False

    @computed_field
    @property
    def returned_count(self) -> int:
        return len(self.items)


class PublicClassroom(BaseModel):
    """Turma pública, identificada por `(subject.code, number, semester)`."""

    model_config = ConfigDict(frozen=True)

    number: str
    semester: str
    schedule: str | None = None
    schedule_description: str | None = None
    room: str | None = None
    vacancies: int | None = None
    occupied: int | None = None
    professors: tuple[str, ...] = ()
    subject: Subject


class NewsAttachment(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str
    url: str


class News(BaseModel):
    """Hora, texto e anexos só vêm de `get_classroom_news`."""

    model_config = ConfigDict(frozen=True)

    id: int
    title: str
    published_on: date
    published_at: datetime | None = None
    content: str | None = None
    attachments: tuple[NewsAttachment, ...] = ()


class PostType(str, enum.Enum):
    NEWS = "news"
    TOPIC = "topic"
    MATERIAL = "material"
    ASSESSMENT = "assessment"


class MaterialKind(str, enum.Enum):
    FILE = "file"
    LINK = "link"
    ACTION = "action"


class ClassroomPost(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    type: PostType
    sigaa_id: str | None = None
    classroom_sigaa_id: int | None = None
    topic_id: str | None = None
    title: str
    content: str | None = None
    published_on: date | None = None
    published_at: datetime | None = None
    starts_on: date | None = None
    ends_on: date | None = None
    starts_at: datetime | None = None
    time_label: str | None = None
    url: str | None = None
    material_kind: MaterialKind | None = None
    attachments: tuple[NewsAttachment, ...] = ()

    @classmethod
    def from_news(cls, news: News) -> ClassroomPost:
        return cls(
            id=f"news:{news.id}",
            type=PostType.NEWS,
            sigaa_id=str(news.id),
            **news.model_dump(exclude={"id"}),
        )


class DashboardPost(BaseModel):
    """Post recente da home, com ID da tarefa quando informado pelo link."""

    model_config = ConfigDict(frozen=True)

    type: PostType
    classroom_sigaa_id: int | None = None
    sigaa_id: str | None = None
    title: str
    published_on: date | None = None
    starts_on: date | None = None
    ends_on: date | None = None


class VacationEnrollmentClassroom(BaseModel):
    """Turma listada na tela de matrícula em turma de férias."""

    model_config = ConfigDict(frozen=True)

    sigaa_id: int
    subject_sigaa_id: int
    subject_code: str
    subject_name: str
    hours: int
    number: str
    semester: str
    unit: str
    professors: tuple[str, ...] = ()
    status: str
    schedule: str | None = None
    room: str | None = None
    requested: bool = False
    can_enroll: bool = False
    can_remove: bool = False
    restriction: str | None = None


class VacationEnrollmentOffer(BaseModel):
    model_config = ConfigDict(frozen=True)

    semester: str
    classrooms: tuple[VacationEnrollmentClassroom, ...] = ()


class EnrollmentReceiptClassroom(BaseModel):
    """Solicitação listada no comprovante de matrícula regular."""

    model_config = ConfigDict(frozen=True)

    classroom_sigaa_id: int | None = None
    subject_code: str
    subject_name: str
    hours: int | None = None
    number: str
    room: str | None = None
    status: str
    re_enrollment: bool = False


class EnrollmentReceipt(BaseModel):
    model_config = ConfigDict(frozen=True)

    number: str
    semester: str
    classrooms: tuple[EnrollmentReceiptClassroom, ...] = ()


class VacationEnrollmentReceiptClassroom(BaseModel):
    """Turma listada no comprovante/atestado de matrícula de férias."""

    model_config = ConfigDict(frozen=True)

    subject_code: str
    subject_name: str
    number: str
    status: str
    schedule: str | None = None
    room: str | None = None
    professors: tuple[str, ...] = ()
    component_type: str | None = None


class VacationEnrollmentReceipt(BaseModel):
    model_config = ConfigDict(frozen=True)

    semester: str
    verification_code: str | None = None
    classrooms: tuple[VacationEnrollmentReceiptClassroom, ...] = ()
