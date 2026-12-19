from datetime import datetime

_MAX_PDF_EXCERPT = 240
_PDF_SEPARATORS = " \t\n:;.,/|%#@&+§*()[]<>=-–—−…"


def _mask_pdf_excerpt(line: str) -> str:
    # Preserva a estrutura das colunas sem guardar o texto original na exceção.
    if len(line) > _MAX_PDF_EXCERPT:
        half = _MAX_PDF_EXCERPT // 2
        line = line[:half] + "…" + line[-(half - 1) :]
    label, colon, value = line.partition(":")
    masked = []
    if colon and label.casefold() in {"currículo", "curriculo", "matriz curricular"}:
        masked.append(label + colon)
        line = value
    for char in line:
        if char in _PDF_SEPARATORS:
            masked.append(char)
        elif char.isdigit():
            masked.append("0")
        elif char.isalpha():
            masked.append("X" if char.isupper() else "x")
        else:
            masked.append("?")
    return "".join(masked)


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
        pdf_context: tuple[int, str] | None = None,
    ) -> None:
        super().__init__(*args)
        self.html = html
        self.method = method
        self.url = url
        self.status_code = status_code
        self.pdf_line = pdf_context[0] if pdf_context else None
        self.pdf_excerpt = _mask_pdf_excerpt(pdf_context[1]) if pdf_context else None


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


class MissingProfilePhoto(DocumentUnavailable):
    """A carteirinha exige foto no perfil do SIGAA."""


class RestaurantStatementUnavailable(SigaaError):
    """O SIGAA informou que o extrato do RU está indisponível."""
