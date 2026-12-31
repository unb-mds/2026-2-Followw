import httpx
import pytest

from sigaa_client import (
    EnrollmentClassroomNotFound,
    EnrollmentProcessing,
    EnrollmentRejected,
    SessionExpired,
    SigaaClient,
    SigaaParseError,
)
from sigaa_client import EnrollmentRejectionReason as Reason
from sigaa_client.private.vacation_enrollments import VacationEnrollments

from .helpers import (
    _CONFIRM_OK_HTML,
    _DASHBOARD_HTML,
    _REMOVE_OK_HTML,
    _VACATION_LIST_HTML,
    _rejection,
    _ScriptedSession,
    _term_html,
)


async def test_solicita_matricula_de_ferias_com_apenas_senha() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _term_html(), _CONFIRM_OK_HTML])
    message = await VacationEnrollments(session).request_vacation_enrollment(
        1631225, "segredo", accept_terms=True
    )

    assert message == "Operação realizada com sucesso!"
    assert len(session.posts) == 3
    assert session.posts[1][1]["id"] == "1631225"
    assert session.posts[1][1]["form_ferias:btn_enroll"] == "form_ferias:btn_enroll"
    confirm_payload = session.posts[2][1]
    assert confirm_payload["javax.faces.ViewState"] == "j_id3"
    assert confirm_payload["confirmacaoMatriculaFerias:inputHiddenOpcaoExibir"] == "2"
    assert confirm_payload["confirmacaoMatriculaFerias:j_id_174"] == "true"
    assert confirm_payload["confirmacaoMatriculaFerias:senha"] == "segredo"
    assert (
        confirm_payload["confirmacaoMatriculaFerias:confirmar"] == "Confirmar Matrícula"
    )


async def test_solicita_matricula_de_ferias_aceita_jsessionid_no_action() -> None:
    term = _term_html().replace(
        "termo_turma_ferias.jsf",
        "termo_turma_ferias.jsf;jsessionid=ABCDEF.app14",
    )
    session = _ScriptedSession([_VACATION_LIST_HTML, term, _CONFIRM_OK_HTML])
    message = await VacationEnrollments(session).request_vacation_enrollment(
        1631225, "segredo", accept_terms=True
    )
    assert message == "Operação realizada com sucesso!"
    assert session.posts[2][0].endswith(
        "termo_turma_ferias.jsf;jsessionid=ABCDEF.app14"
    )


async def test_sem_aceite_recusa_antes_de_abrir_o_menu() -> None:
    session = _ScriptedSession([])
    with pytest.raises(EnrollmentRejected) as error:
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=False
        )
    assert error.value.reason is Reason.TERMS_NOT_ACCEPTED
    assert session.posts == []


@pytest.mark.parametrize(
    ("campo", "opcao"),
    [
        ('<input type="text" name="confirmacaoMatriculaFerias:cpf" />', "3"),
        ('<input type="text" name="confirmacaoMatriculaFerias:Data" />', "1"),
    ],
)
async def test_confirmacao_adicional_envia_a_opcao_de_apenas_senha(
    campo: str, opcao: str
) -> None:
    term = _term_html(campo, option=opcao)
    session = _ScriptedSession([_VACATION_LIST_HTML, term, _CONFIRM_OK_HTML])
    await VacationEnrollments(session).request_vacation_enrollment(
        1631225, "segredo", accept_terms=True
    )

    payload = session.posts[2][1]
    assert payload["confirmacaoMatriculaFerias:inputHiddenOpcaoExibir"] == "2"
    assert payload["confirmacaoMatriculaFerias:senha"] == "segredo"


@pytest.mark.parametrize(
    ("turma", "motivo"),
    [
        (1630913, Reason.RESERVED_CLASSROOM),
        (1631635, Reason.ALREADY_REQUESTED),
    ],
)
async def test_recusa_na_lista_sem_clicar_na_seta(turma: int, motivo: Reason) -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML])
    with pytest.raises(EnrollmentRejected) as error:
        await VacationEnrollments(session).request_vacation_enrollment(
            turma, "segredo", accept_terms=True
        )
    assert error.value.reason is motivo
    assert len(session.posts) == 1


async def test_solicita_matricula_em_turma_inexistente_levanta_not_found() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML])
    with pytest.raises(EnrollmentClassroomNotFound, match="9999999"):
        await VacationEnrollments(session).request_vacation_enrollment(
            9999999, "segredo", accept_terms=True
        )


@pytest.mark.parametrize("na_abertura", [True, False])
async def test_ferias_cursadas_tem_a_mesma_prioridade_na_abertura_e_na_selecao(
    na_abertura,
):
    erros = _rejection(
        "Você já cursou uma turma de férias no período 2026.4</li><li>Você já solicitou matrícula nesta turma."
    )
    session = _ScriptedSession([erros] if na_abertura else [_VACATION_LIST_HTML, erros])
    with pytest.raises(EnrollmentRejected) as exc:
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert exc.value.reason is Reason.VACATION_ALREADY_TAKEN


@pytest.mark.parametrize("na_abertura", [True, False])
async def test_processamento_de_matriculas_levanta_enrollment_processing(na_abertura):
    erros = _rejection(
        "Não é possível realizar matrícula no momento. "
        "Por favor aguarde até o fim do processamento das matrículas."
    )
    session = _ScriptedSession([erros] if na_abertura else [_VACATION_LIST_HTML, erros])
    with pytest.raises(EnrollmentProcessing):
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )


@pytest.mark.parametrize(
    ("motivo", "aviso"),
    [
        (
            Reason.ALREADY_REQUESTED,
            "Você já solicitou matrícula nesta turma de férias.",
        ),
        (
            Reason.VACATION_ALREADY_TAKEN,
            "Você já cursou uma turma de férias no período 2026.4",
        ),
        (
            Reason.SCHEDULE_CONFLICT,
            (
                "Ocorreram choque de horários com as solicitações de turmas realizada pelo discente "
                "000000000 - ALUNO EXEMPLO: FCE0192 - Turma 01 (256T12345) e FGA0083 - Turma 01 (2T12)"
            ),
        ),
    ],
)
async def test_recusa_antes_do_termo_nao_envia_senha(
    motivo: Reason, aviso: str
) -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _rejection(aviso)])
    with pytest.raises(EnrollmentRejected) as error:
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert error.value.reason is motivo
    assert error.value.original_message == aviso
    assert "ALUNO EXEMPLO" not in str(error.value)
    assert len(session.posts) == 2
    assert all("segredo" not in payload.values() for _, payload in session.posts)


@pytest.mark.parametrize(
    ("motivo", "aviso"),
    [
        (Reason.UNKNOWN, "Nova regra do SIGAA."),
        (
            Reason.TERMS_NOT_ACCEPTED,
            "Para efetuar a matrícula, é necessário aceitar os Termos de Matrícula em Turmas de Férias.",
        ),
        (
            Reason.INVALID_CONFIRMATION_DATA,
            "Dados Incorretos, a operação não foi realizada.",
        ),
        (
            Reason.MISSING_PREREQUISITE,
            (
                "O Discente 000000000 - ALUNO EXEMPLO não pode cursar ou integralizar o componente "
                "FCE0192 - DO ÁTOMO À CÉLULA, pois não possui os pré-requisitos necessários."
            ),
        ),
    ],
)
async def test_recusa_na_confirmacao_prevalece_sobre_aviso_e_nao_repete_envio(
    motivo: Reason,
    aviso: str,
) -> None:
    session = _ScriptedSession(
        [_VACATION_LIST_HTML, _term_html(), _rejection(aviso) + _CONFIRM_OK_HTML]
    )
    with pytest.raises(EnrollmentRejected) as error:
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert error.value.reason is motivo
    assert error.value.original_message == aviso
    assert len(session.posts) == 3


@pytest.mark.parametrize(
    ("original", "alterado"),
    [
        ("FCE0192", "FCE0193"),
        ("Turma 01", "Turma 02"),
        ("2026.4", "2027.4"),
        ("j_id3", ""),
        ("inputHiddenOpcaoExibir", "outroCampo"),
        ("Aceita os termos descritos acima?", "Outra pergunta?"),
        ('value="false"', 'value="true"'),
        ('value="true"', 'value="true" disabled'),
        ('j_id_174" value="false"', 'outro" value="false"'),
        (
            "Aceita os termos",
            '<input type="radio" name="outra" value="true"> Aceita os termos',
        ),
        ("/sigaa/graduacao/", "/sigaa/outra/"),
        ("termo_turma_ferias.jsf", "termo_turma_ferias.jsf?extra=1"),
        ("termo_turma_ferias.jsf", "termo_turma_ferias.jsf;jsessionid=abc/outra"),
        ("termo_turma_ferias.jsf", "termo_turma_ferias.jsf;jsessionid="),
        ("confirmacaoMatriculaFerias:senha", "outra:senha"),
    ],
)
async def test_termo_inconsistente_interrompe_antes_de_enviar_senha(
    original: str, alterado: str
) -> None:
    session = _ScriptedSession(
        [_VACATION_LIST_HTML, _term_html().replace(original, alterado)]
    )
    with pytest.raises(SigaaParseError):
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 2


async def test_nao_remove_quando_link_indica_outra_turma() -> None:
    page = _VACATION_LIST_HTML.replace("'id':'1631635'", "'id':'1631225'")
    session = _ScriptedSession([page])
    with pytest.raises(SigaaParseError):
        await VacationEnrollments(session).remove_vacation_enrollment(1631635)
    assert len(session.posts) == 1


async def test_aviso_informativo_nao_confirma_matricula() -> None:
    info = '<ul class="info"><li>Confira seu horário.</li></ul>'
    session = _ScriptedSession([_VACATION_LIST_HTML, _term_html(), info])
    with pytest.raises(SigaaParseError, match="não confirmou"):
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 3


async def test_sucesso_da_solicitacao_nao_confirma_remocao() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _CONFIRM_OK_HTML])
    with pytest.raises(SigaaParseError, match="não confirmou"):
        await VacationEnrollments(session).remove_vacation_enrollment(1631635)


async def test_remove_solicitacao_de_matricula_de_ferias() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _REMOVE_OK_HTML])
    message = await VacationEnrollments(session).remove_vacation_enrollment(1631635)

    assert message == "Solicitação de Matrícula removido(a) com sucesso."
    assert len(session.posts) == 2
    assert session.posts[1][1]["id"] == "1631635"
    assert session.posts[1][1]["form_ferias:btn_remove"] == "form_ferias:btn_remove"


async def test_remove_matricula_sem_botao_de_remocao_levanta_recusa() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML])
    with pytest.raises(EnrollmentRejected) as error:
        await VacationEnrollments(session).remove_vacation_enrollment(1631225)
    assert error.value.reason is Reason.REMOVAL_UNAVAILABLE
    assert len(session.posts) == 1


async def test_remove_matricula_sem_confirmacao_levanta_erro_de_parse() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, "<html><body></body></html>"])
    with pytest.raises(SigaaParseError, match="não confirmou a remoção"):
        await VacationEnrollments(session).remove_vacation_enrollment(1631635)


@pytest.mark.parametrize("falha", [SessionExpired, httpx.ReadTimeout])
async def test_falha_apos_envio_nao_repete_confirmacao(falha: type[Exception]) -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, _term_html(), falha("falha")])
    with pytest.raises(falha):
        await VacationEnrollments(session).request_vacation_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 3


async def test_timeout_nao_repete_remocao() -> None:
    session = _ScriptedSession([_VACATION_LIST_HTML, httpx.ReadTimeout("timeout")])
    with pytest.raises(httpx.ReadTimeout):
        await VacationEnrollments(session).remove_vacation_enrollment(1631635)
    assert len(session.posts) == 2


@pytest.mark.parametrize("status", [307, 308])
async def test_redirecionamento_nao_repete_post_com_senha(status: int) -> None:
    responses = iter(
        [
            httpx.Response(200, text=_DASHBOARD_HTML),
            httpx.Response(200, text=_VACATION_LIST_HTML),
            httpx.Response(200, text=_term_html()),
            httpx.Response(status, headers={"location": "/sigaa/destino"}),
        ]
    )

    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url.path != "/sigaa/destino"
        return next(responses)

    async with SigaaClient(
        session_token="teste", transport=httpx.MockTransport(handle)
    ) as client:
        with pytest.raises(SigaaParseError, match="Redirecionamento"):
            await client.vacation_enrollments.request_vacation_enrollment(
                1631225, "segredo", accept_terms=True
            )
