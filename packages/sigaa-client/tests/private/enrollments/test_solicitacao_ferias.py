from datetime import date

import httpx
import pytest

from sigaa_client import (
    EnrollmentClassroomNotFound,
    EnrollmentRejected,
    SigaaParseError,
)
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
        <td>DOCENTE A (60h)</td>
        <td>ABERTA</td>
        <td>256T12345</td>
        <td>UAC 03</td>
        <td></td>
        <td>
          <a onclick="if(typeof jsfcljs == 'function'){jsfcljs(document.getElementById('form_ferias'),{'form_ferias:btn_enroll':'form_ferias:btn_enroll','id':'1631225'},'');}return false">
            <img src="/sigaa/img/seta.gif" alt="Solicitar Matrícula" />
          </a>
        </td>
      </tr>
      <tr class="disciplina">
        <td><a onclick="PainelTurma.show(1631635)"></a></td>
        <td><a onclick="PainelComponente.show(180001, '#nivel_')">FGA0083 - APRENDIZADO DE MÁQUINA (60h) - Turma: 01 (2026.4)</a> (Matrícula solicitada)</td>
        <td>DOCENTE B (60h)</td>
        <td>ABERTA</td>
        <td>4M12345</td>
        <td>MOCAP</td>
        <td></td>
        <td>
          <a onclick="var a=function(){return confirm('Confirma?');};var b=function(){jsfcljs(document.getElementById('form_ferias'),{'form_ferias:btn_remove':'form_ferias:btn_remove','id':'1631635'},'');};return b();">
            <img src="/sigaa/img/cronograma/remover.gif" alt="Remover Matrícula" />
          </a>
        </td>
      </tr>
      <tr class="disciplina">
        <td><a onclick="PainelTurma.show(1630913)"></a></td>
        <td><a onclick="PainelComponente.show(190037, '#nivel_')">FCE0405 - ANÁLISES TOXICOLÓGICAS (30h) - Turma: 01 (2026.4)</a></td>
        <td>DOCENTE C (30h)</td>
        <td>ABERTA</td>
        <td>246M234</td>
        <td>UAC 09</td>
        <td>Essa turma está reservada para matrizes curriculares específicas</td>
        <td><img src="/sigaa/img/graduacao/matriculas/restricao_reserva.png" /></td>
      </tr>
    </tbody>
  </table>
</form>
</body></html>
"""


def _term_html(extra_field: str = "") -> str:
    return f"""
<html><body>
<form id="confirmacaoMatriculaFerias" name="confirmacaoMatriculaFerias" action="/sigaa/graduacao/solicitacao_turma/termo_turma_ferias.jsf" method="post">
  <input type="hidden" name="confirmacaoMatriculaFerias" value="confirmacaoMatriculaFerias" />
  <input type="radio" name="confirmacaoMatriculaFerias:aceita" value="true" />
  <input type="radio" name="confirmacaoMatriculaFerias:aceita" value="false" checked="checked" />
  <input type="hidden" name="confirmacaoMatriculaFerias:inputHiddenOpcaoExibir" value="2" />
  {extra_field}
  <input type="password" name="confirmacaoMatriculaFerias:senha" value="" />
  <input type="submit" name="confirmacaoMatriculaFerias:confirmar" value="Confirmar Matrícula" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id3" />
</form>
</body></html>
"""


_CONFIRM_OK_HTML = """
<html><body><ul class="info"><li>Operação realizada com sucesso!</li></ul></body></html>
"""

_REMOVE_OK_HTML = """
<html><body><ul class="info"><li>Solicitação de Matrícula removido(a) com sucesso.</li></ul></body></html>
"""

_REJECTED_HTML = """
<html><body><ul class="erros"><li>Senha inválida.</li></ul></body></html>
"""


class _ScriptedSession:
    def __init__(self, post_responses: list[str]) -> None:
        self._post_responses = list(post_responses)
        self.posts: list[tuple[str, dict[str, str]]] = []

    async def get(self, url: str, **_: object) -> httpx.Response:
        return httpx.Response(200, text=_DASHBOARD_HTML)

    async def post(self, url: str, data: dict[str, str], **_: object) -> httpx.Response:
        self.posts.append((url, data))
        return httpx.Response(200, text=self._post_responses.pop(0))


async def test_solicita_matricula_de_ferias_com_apenas_senha() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(), _CONFIRM_OK_HTML])
    message = await Enrollments(session).request_summer_enrollment(1631225, "segredo")

    assert message == "Operação realizada com sucesso!"
    assert len(session.posts) == 3
    assert session.posts[1][1]["id"] == "1631225"
    assert session.posts[1][1]["form_ferias:btn_enroll"] == "form_ferias:btn_enroll"
    confirm_payload = session.posts[2][1]
    assert confirm_payload["confirmacaoMatriculaFerias:aceita"] == "true"
    assert confirm_payload["confirmacaoMatriculaFerias:senha"] == "segredo"
    assert (
        confirm_payload["confirmacaoMatriculaFerias:confirmar"] == "Confirmar Matrícula"
    )


async def test_solicita_matricula_de_ferias_preenche_cpf_quando_exigido() -> None:
    cpf_input = '<input type="text" name="confirmacaoMatriculaFerias:cpf" value="" />'
    session = _ScriptedSession(
        [_SUMMER_LIST_HTML, _term_html(cpf_input), _CONFIRM_OK_HTML]
    )
    message = await Enrollments(session).request_summer_enrollment(
        1631225, "segredo", cpf="123.456.789-00"
    )

    assert message == "Operação realizada com sucesso!"
    assert session.posts[2][1]["confirmacaoMatriculaFerias:cpf"] == "123.456.789-00"


async def test_solicita_matricula_de_ferias_recusa_quando_sigaa_pede_cpf_ausente() -> (
    None
):
    cpf_input = '<input type="text" name="confirmacaoMatriculaFerias:cpf" value="" />'
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(cpf_input)])

    with pytest.raises(EnrollmentRejected, match="CPF"):
        await Enrollments(session).request_summer_enrollment(1631225, "segredo")
    assert len(session.posts) == 2


async def test_solicita_matricula_de_ferias_preenche_data_de_nascimento() -> None:
    date_input = '<input type="text" name="confirmacaoMatriculaFerias:Data" value="" />'
    session = _ScriptedSession(
        [_SUMMER_LIST_HTML, _term_html(date_input), _CONFIRM_OK_HTML]
    )
    message = await Enrollments(session).request_summer_enrollment(
        1631225, "segredo", birth_date=date(2004, 5, 19)
    )

    assert message == "Operação realizada com sucesso!"
    assert session.posts[2][1]["confirmacaoMatriculaFerias:Data"] == "19/05/2004"


async def test_solicita_matricula_de_ferias_recusa_quando_sigaa_pede_data_ausente() -> (
    None
):
    date_input = '<input type="text" name="confirmacaoMatriculaFerias:Data" value="" />'
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(date_input)])

    with pytest.raises(EnrollmentRejected, match="data de nascimento"):
        await Enrollments(session).request_summer_enrollment(1631225, "segredo")


async def test_solicita_matricula_em_turma_restrita_levanta_recusa() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentRejected, match="reservada para matrizes"):
        await Enrollments(session).request_summer_enrollment(1630913, "segredo")


async def test_solicita_matricula_em_turma_inexistente_levanta_not_found() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentClassroomNotFound, match="9999999"):
        await Enrollments(session).request_summer_enrollment(9999999, "segredo")


async def test_solicita_matricula_com_erro_na_confirmacao_levanta_recusa() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _term_html(), _REJECTED_HTML])
    with pytest.raises(EnrollmentRejected, match="Senha inválida"):
        await Enrollments(session).request_summer_enrollment(1631225, "errada")


async def test_remove_solicitacao_de_matricula_de_ferias() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, _REMOVE_OK_HTML])
    message = await Enrollments(session).remove_summer_enrollment(1631635)

    assert message == "Solicitação de Matrícula removido(a) com sucesso."
    assert len(session.posts) == 2
    assert session.posts[1][1]["id"] == "1631635"
    assert session.posts[1][1]["form_ferias:btn_remove"] == "form_ferias:btn_remove"


async def test_remove_matricula_sem_botao_de_remocao_levanta_recusa() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML])
    with pytest.raises(EnrollmentRejected, match="removível"):
        await Enrollments(session).remove_summer_enrollment(1631225)


async def test_remove_matricula_sem_confirmacao_levanta_erro_de_parse() -> None:
    session = _ScriptedSession([_SUMMER_LIST_HTML, "<html><body></body></html>"])
    with pytest.raises(SigaaParseError, match="não confirmou a remoção"):
        await Enrollments(session).remove_summer_enrollment(1631635)
