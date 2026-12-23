from contextlib import asynccontextmanager

import httpx

from sigaa_client.config import DASHBOARD_PATH, SIGAA_BASE_URL

_DASHBOARD_HTML = """
<html><body>
<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf" method="post">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id1" />
</form>
</body></html>
"""

_VACATION_LIST_HTML = """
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


def _portal() -> httpx.Response:
    """A retirada ignorada: o SIGAA volta ao portal sem avisar nada."""
    request = httpx.Request("GET", f"{SIGAA_BASE_URL}{DASHBOARD_PATH}")
    return httpx.Response(200, text=_DASHBOARD_HTML, request=request)


class _ScriptedSession:
    def __init__(self, post_responses: list[str | httpx.Response | Exception]) -> None:
        self._post_responses = list(post_responses)
        self.gets = 0
        self.renewals = 0
        self.posts: list[tuple[str, dict[str, str]]] = []

    async def renew(self) -> str:
        self.renewals += 1
        return "nova"

    async def get(self, url: str, **_: object) -> httpx.Response:
        self.gets += 1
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
        if isinstance(result, httpx.Response):
            return result
        return httpx.Response(200, text=result)
