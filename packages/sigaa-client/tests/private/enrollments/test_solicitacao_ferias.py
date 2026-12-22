from contextlib import asynccontextmanager

import httpx
import pytest

from sigaa_client import (
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    SessionExpired,
    SigaaClient,
    SigaaParseError,
)
from sigaa_client import EnrollmentRejectionReason as Reason
from sigaa_client.private.enrollments import Enrollments

_DASHBOARD_HTML = """
<html><body>
<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf" method="post">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id1" />
</form>
</body></html>
"""

_SUMMER_LIST_HTML = """
<html><body>
<form id="form_ferias" name="form_ferias" action="/sigaa/graduacao/matricula/ferias/turmas_ferias.jsf" method="post">
  <input type="hidden" name="form_ferias" value="form_ferias" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id2" />
  <table id="lista-turmas-curriculo" class="listagem">
    <caption>Turmas de Férias Abertas para período 2026.4 (3)</caption>
    <tbody>
      <tr class="periodo"><td colspan="8">FCTE</td></tr>
      <tr class="disciplina">
        <td><a onclick="PainelTurma.show(1631225)"></a></td>
        <td><a onclick="PainelComponente.show(185300, '#nivel_')">FCE0192 - DO ÁTOMO À CÉLULA (60h) - Turma: 01 (2026.4)</a></td>
        <td>DOCENTE A (60h)</td><td>ABERTA</td>
        <td>256T12345</td><td>UAC 03</td><td></td>
        <td>
          <a onclick="if(typeof jsfcljs == 'function'){jsfcljs(document.getElementById('form_ferias'),{'form_ferias:btn_enroll':'form_ferias:btn_enroll','id':'1631225'},'');}return false">
            <img src="/sigaa/img/seta.gif" alt="Solicitar Matrícula" />
          </a>
        </td>
      </tr>
      <tr class="disciplina">
        <td><a onclick="PainelTurma.show(1631635)"></a></td>
        <td><a onclick="PainelComponente.show(180001, '#nivel_')">FGA0083 - APRENDIZADO DE MÁQUINA (60h) - Turma: 01 (2026.4)</a> (Matrícula solicitada)</td>
        <td>DOCENTE B (60h)</td><td>ABERTA</td>
        <td>4M12345</td><td>MOCAP</td><td></td>
        <td>
          <a onclick="jsfcljs(this,{'form_ferias:btn_enroll':'form_ferias:btn_enroll','id':'1631635'},'')">
            <img alt="Solicitar Matrícula" />
          </a>
          <a onclick="var a=function(){return confirm('Confirma?');};var b=function(){jsfcljs(document.getElementById('form_ferias'),{'form_ferias:btn_remove':'form_ferias:btn_remove','id':'1631635'},'');};return b();">
            <img src="/sigaa/img/cronograma/remover.gif" alt="Remover Matrícula" />
          </a>
        </td>
      </tr>
      <tr class="disciplina">
        <td><a onclick="PainelTurma.show(1630913)"></a></td>
        <td><a onclick="PainelComponente.show(190037, '#nivel_')">FCE0405 - ANÁLISES TOXICOLÓGICAS (30h) - Turma: 01 (2026.4)</a></td>
        <td>DOCENTE C (30h)</td><td>ABERTA</td>
        <td>246M234</td><td>UAC 09</td>
        <td>Essa turma está reservada para matrizes curriculares específicas</td>
        <td><img src="/sigaa/img/graduacao/matriculas/restricao_reserva.png" /></td>
      </tr>
    </tbody>
  </table>
</form>
</body></html>
"""


def _term_html(extra_field: str = "", *, option: str = "2") -> str:
    return f"""
<html><body>
<form id="confirmacaoMatriculaFerias" name="confirmacaoMatriculaFerias" action="/sigaa/graduacao/solicitacao_turma/termo_turma_ferias.jsf" method="post">
  <p>Autorizo minha matrícula na disciplina FCE0192, DO ÁTOMO À CÉLULA, Turma 01,
  oferecida no período letivo especial de férias 2026.4, estando ciente das condições.</p>
  <input type="hidden" name="confirmacaoMatriculaFerias" value="confirmacaoMatriculaFerias" />
  Aceita os termos descritos acima?
  <input type="radio" name="confirmacaoMatriculaFerias:j_id_174" value="true" /> Sim
  <input type="radio" name="confirmacaoMatriculaFerias:j_id_174" value="false" checked="checked" /> Não
  <input type="hidden" name="confirmacaoMatriculaFerias:inputHiddenOpcaoExibir" value="{option}" />
  {extra_field}
  <input type="password" name="confirmacaoMatriculaFerias:senha" value="" />
  <input type="submit" name="confirmacaoMatriculaFerias:confirmar" value="Confirmar Matrícula" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id3" />
</form>
</body></html>
"""


_CONFIRM_OK_HTML = '<ul class="info"><li>Operação realizada com sucesso!</li></ul>'

_REMOVE_OK_HTML = """
<html><body><ul class="info"><li>Solicitação de Matrícula removido(a) com sucesso.</li></ul></body></html>
"""


def _rejection(message: str) -> str:
    return f'<ul class="erros"><li>{message}</li></ul>'


class _ScriptedSession:
    def __init__(self, post_responses: list[str | Exception]) -> None:
        self._post_responses = list(post_responses)
        self.posts: list[tuple[str, dict[str, str]]] = []

    async def get(self, url: str, **_: object) -> httpx.Response:
        return httpx.Response(200, text=_DASHBOARD_HTML)

    @asynccontextmanager
    async def stream(
        self,
        method: str,
        url: str,
        *,
        data: dict[str, str],
        allow_renewal: bool,
        **_: object,
    ):
        assert method == "POST" and not allow_renewal
        yield await self.post(url, data)

    async def post(self, url: str, data: dict[str, str], **_: object) -> httpx.Response:
        self.posts.append((url, data))
        result = self._post_responses.pop(0)
        if isinstance(result, Exception):
            raise result
        return httpx.Response(200, text=result)


async def test_solicita_matricula_de_ferias_com_apenas_senha() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(), _CONFIRM_OK_HTML])
    message = await Enrollments(session).request_summer_enrollment(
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
    session = _ScriptedSession([_SUMMER_LIST_HTML, term, _CONFIRM_OK_HTML])
    message = await Enrollments(session).request_summer_enrollment(
        1631225, "segredo", accept_terms=True
    )
    assert message == "Operação realizada com sucesso!"
    assert session.posts[2][0].endswith(
        "termo_turma_ferias.jsf;jsessionid=ABCDEF.app14"
    )


async def test_sem_aceite_recusa_antes_de_abrir_o_menu() -> None:
    session = _ScriptedSession([])
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).request_summer_enrollment(
            1631225, "segredo", accept_terms=False
        )
    assert error.value.reason is Reason.TERMS_NOT_ACCEPTED
    assert session.posts == []


@pytest.mark.parametrize(
    ("campo", "opcao"),
    [
        ('<input type="text" name="confirmacaoMatriculaFerias:cpf" />', "3"),
        ('<input type="text" name="confirmacaoMatriculaFerias:Data" />', "2"),
        ('<input type="password" name="outro" />', "2"),
        ('<input type="number" name="outro" />', "2"),
        ("", "3"),
    ],
)
async def test_confirmacao_adicional_interrompe_sem_enviar_senha(
    campo: str, opcao: str
) -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(campo, option=opcao)])
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).request_summer_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert error.value.reason is Reason.ADDITIONAL_CONFIRMATION_REQUIRED
    assert len(session.posts) == 2
    assert all("segredo" not in data.values() for _, data in session.posts)


@pytest.mark.parametrize(
    ("turma", "motivo"),
    [
        (1630913, Reason.RESERVED_CLASSROOM),
        (1631635, Reason.ALREADY_REQUESTED),
    ],
)
async def test_recusa_na_lista_sem_clicar_na_seta(turma: int, motivo: Reason) -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).request_summer_enrollment(
            turma, "segredo", accept_terms=True
        )
    assert error.value.reason is motivo
    assert len(session.posts) == 1


async def test_solicita_matricula_em_turma_inexistente_levanta_not_found() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentClassroomNotFound, match="9999999"):
        await Enrollments(session).request_summer_enrollment(
            9999999, "segredo", accept_terms=True
        )


@pytest.mark.parametrize(
    ("motivo", "aviso"),
    [
        (
            Reason.ALREADY_REQUESTED,
            "Você já solicitou matrícula nesta turma de férias.",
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
    session = _ScriptedSession([_SUMMER_LIST_HTML, _rejection(aviso)])
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).request_summer_enrollment(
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
        [_SUMMER_LIST_HTML, _term_html(), _rejection(aviso) + _CONFIRM_OK_HTML]
    )
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).request_summer_enrollment(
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
        [_SUMMER_LIST_HTML, _term_html().replace(original, alterado)]
    )
    with pytest.raises(SigaaParseError):
        await Enrollments(session).request_summer_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 2


async def test_nao_remove_quando_link_indica_outra_turma() -> None:
    page = _SUMMER_LIST_HTML.replace("'id':'1631635'", "'id':'1631225'")
    session = _ScriptedSession([page])
    with pytest.raises(SigaaParseError):
        await Enrollments(session).remove_summer_enrollment(1631635)
    assert len(session.posts) == 1


async def test_aviso_informativo_nao_confirma_matricula() -> None:
    info = '<ul class="info"><li>Confira seu horário.</li></ul>'
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(), info])
    with pytest.raises(SigaaParseError, match="não confirmou"):
        await Enrollments(session).request_summer_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 3


async def test_sucesso_da_solicitacao_nao_confirma_remocao() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _CONFIRM_OK_HTML])
    with pytest.raises(SigaaParseError, match="não confirmou"):
        await Enrollments(session).remove_summer_enrollment(1631635)


async def test_remove_solicitacao_de_matricula_de_ferias() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _REMOVE_OK_HTML])
    message = await Enrollments(session).remove_summer_enrollment(1631635)

    assert message == "Solicitação de Matrícula removido(a) com sucesso."
    assert len(session.posts) == 2
    assert session.posts[1][1]["id"] == "1631635"
    assert session.posts[1][1]["form_ferias:btn_remove"] == "form_ferias:btn_remove"


async def test_remove_matricula_sem_botao_de_remocao_levanta_recusa() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentRejected) as error:
        await Enrollments(session).remove_summer_enrollment(1631225)
    assert error.value.reason is Reason.REMOVAL_UNAVAILABLE
    assert len(session.posts) == 1


async def test_remove_matricula_sem_confirmacao_levanta_erro_de_parse() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, "<html><body></body></html>"])
    with pytest.raises(SigaaParseError, match="não confirmou a remoção"):
        await Enrollments(session).remove_summer_enrollment(1631635)


@pytest.mark.parametrize("falha", [SessionExpired, httpx.ReadTimeout])
async def test_falha_apos_envio_nao_repete_confirmacao(falha: type[Exception]) -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(), falha("falha")])
    with pytest.raises(falha):
        await Enrollments(session).request_summer_enrollment(
            1631225, "segredo", accept_terms=True
        )
    assert len(session.posts) == 3


async def test_timeout_nao_repete_remocao() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, httpx.ReadTimeout("timeout")])
    with pytest.raises(httpx.ReadTimeout):
        await Enrollments(session).remove_summer_enrollment(1631635)
    assert len(session.posts) == 2


@pytest.mark.parametrize("status", [307, 308])
async def test_redirecionamento_nao_repete_post_com_senha(status: int) -> None:
    responses = iter(
        [
            httpx.Response(200, text=_DASHBOARD_HTML),
            httpx.Response(200, text=_SUMMER_LIST_HTML),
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
            await client.enrollments.request_summer_enrollment(
                1631225, "segredo", accept_terms=True
            )
