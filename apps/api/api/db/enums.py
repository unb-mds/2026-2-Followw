import enum


class UserLevel(str, enum.Enum):
    GRADUACAO = "Graduação"
    POS_GRADUACAO = "Pós-graduação"
    LATO_SENSU = "Lato Sensu"
    STRICTO_SENSU = "Stricto Sensu"
    MESTRADO = "Mestrado"
    DOUTORADO = "Doutorado"


class ClassroomRole(str, enum.Enum):
    ALUNO = "aluno"
    MONITOR = "monitor"


class ClassroomStatus(str, enum.Enum):
    CURSANDO = "cursando"
    TRANCADO = "trancado"
    CONCLUIDO = "concluido"
    PENDING_ENROLLMENT = "pending_enrollment"
    DENIED = "denied"


class CompletedSubjectStatus(str, enum.Enum):
    CUMP = "CUMP"
    DISP = "DISP"


class LessonStatus(str, enum.Enum):
    PRESENTE = "presente"
    FALTA = "falta"
    NAO_REGISTRADA = "nao_registrada"
    CANCELADA = "cancelada"
