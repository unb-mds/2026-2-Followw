from datetime import datetime
from enum import StrEnum

_MAX_PDF_EXCERPT = 240


def _pdf_excerpt(text: str) -> str:
    if len(text) <= _MAX_PDF_EXCERPT:
        return text
    half = _MAX_PDF_EXCERPT // 2
    return text[:half] + "…" + text[-(half - 1) :]


class SigaaError(Exception):
    """Base de todos os erros do pacote."""


class AuthenticationFailed(SigaaError):
    """O CAS rejeitou as credenciais."""


class SessionExpired(SigaaError):
    """A sessão morreu e a operação não pôde ser recuperada."""


class SessionRenewed(SessionExpired):
    """A sessão foi renovada; o resource precisa reconstruir a operação JSF."""


class SigaaParseError(SigaaError):
    """O HTML ou PDF não tem a estrutura esperada."""

    def __init__(
        self,
        *args: object,
        html: str | None = None,
        method: str | None = None,
        url: str | None = None,
        status_code: int | None = None,
        redirect_path: str | None = None,
        pdf_context: tuple[int, str] | None = None,
    ) -> None:
        super().__init__(*args)
        self.html = html
        self.method = method
        self.url = url
        self.status_code = status_code
        self.redirect_path = redirect_path
        self.pdf_line = pdf_context[0] if pdf_context else None
        self.pdf_excerpt = _pdf_excerpt(pdf_context[1]) if pdf_context else None


class ClassroomUnavailable(SigaaParseError):
    """O SIGAA exibiu sua tela de erro interno ao abrir a turma."""


class LinkChoiceRequired(SigaaParseError):
    """A conta tem mais de um vínculo e falta escolher qual usar."""

    def __init__(self, links: list) -> None:
        super().__init__("A conta tem mais de um vínculo e nenhum foi escolhido.")
        self.links = links


class ProfileUnavailable(SigaaError):
    """O SIGAA exibiu uma página de erro no lugar do perfil."""


class ProfileReadFailedAfterEdit(SigaaError):
    """O formulário confirmou a edição, mas a leitura do painel falhou."""

    def __init__(
        self, *, photo: str | None, bio: str | None, confirmed_at: datetime
    ) -> None:
        super().__init__("O SIGAA confirmou a edição, mas o painel está indisponível.")
        self.photo = photo
        self.bio = bio
        self.confirmed_at = confirmed_at


class ClassroomNotFound(SigaaError):
    """A turma não está no histórico do usuário."""


class NewsNotFound(SigaaError):
    """A notícia não está na listagem da turma solicitada."""


class MaterialNotFound(SigaaError):
    """O arquivo não está nos tópicos da turma solicitada."""


class InstitutionalEvaluationInvalidAnswer(SigaaError, ValueError):
    """A alteração não é compatível com os campos do questionário."""


class InstitutionalEvaluationNotFound(SigaaError):
    """A avaliação não está na lista disponível para o discente."""


class InstitutionalEvaluationAlreadyAnswered(SigaaError):
    """O SIGAA informou que a avaliação já foi respondida pelo discente."""


class InstitutionalEvaluationRejected(SigaaError):
    """O SIGAA informou por que recusou a gravação da avaliação."""


class InstitutionalEvaluationWriteUnconfirmed(SigaaError):
    """A gravação foi tentada, mas não há confirmação de seu resultado."""


class InternshipNotFound(SigaaError):
    """A referência da oferta está inválida, expirada ou ambígua no mural."""


class SigaaSearchError(SigaaError):
    """O SIGAA recusou os filtros da busca e disse o porquê."""


class DocumentUnavailable(SigaaError):
    """O SIGAA recusou emitir o documento e disse o porquê."""


class EnrollmentUnavailable(SigaaError):
    """O SIGAA informou que a matrícula ou o comprovante está indisponível."""


class EnrollmentNotFound(EnrollmentUnavailable):
    """O SIGAA confirmou que não há matrículas ou solicitações no período."""


class EnrollmentProcessing(EnrollmentUnavailable):
    """O SIGAA bloqueou a matrícula ou o comprovante durante o processamento."""


class EnrollmentClassroomNotFound(SigaaError):
    """A turma não está na listagem de matrícula do SIGAA."""


class EnrollmentRejectionReason(StrEnum):
    RESERVED_CLASSROOM = "reserved_classroom"
    ALREADY_REQUESTED = "already_requested"
    VACATION_ALREADY_TAKEN = "vacation_already_taken"
    SCHEDULE_CONFLICT = "schedule_conflict"
    MISSING_PREREQUISITE = "missing_prerequisite"
    TERMS_NOT_ACCEPTED = "terms_not_accepted"
    INVALID_CONFIRMATION_DATA = "invalid_confirmation_data"
    REMOVAL_UNAVAILABLE = "removal_unavailable"
    UNKNOWN = "unknown"


class EnrollmentRejected(SigaaError):
    """Recusa de matrícula ou remoção. A mensagem original pode identificar o discente."""

    def __init__(
        self, reason: EnrollmentRejectionReason, original_message: str | None = None
    ) -> None:
        super().__init__(f"Operação de matrícula recusada ({reason}).")
        self.reason = reason
        self.original_message = original_message


class MissingProfilePhoto(DocumentUnavailable):
    """A carteirinha exige foto no perfil do SIGAA."""


class RestaurantStatementUnavailable(SigaaError):
    """O SIGAA informou que o extrato do RU está indisponível."""


class RestaurantStatementProcessing(RestaurantStatementUnavailable):
    """O SIGAA bloqueou o extrato durante o processamento de matrículas."""


class GradesUnavailable(SigaaError):
    """O SIGAA informou que o relatório de notas está indisponível."""
