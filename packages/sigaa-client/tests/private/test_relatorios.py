from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import DocumentUnavailable, SigaaParseError
from sigaa_client.private.documents import _CERTIFICATE_MENU_ACTION, Documents
from sigaa_client.private.grades import GRADES_MENU_ACTION

MENU = """
<form id="menu:form_menu_discente" name="menu:form_menu_discente"
      action="/sigaa/portais/discente/discente.jsf">
  <input type="hidden" name="jscook_action">
  <input type="hidden" name="javax.faces.ViewState" value="VS1">
</form>
"""
CERTIFICATE = """
<div id="relatorio-container"><div id="relatorio"><h3>Atestado de Matrícula</h3>
<table id="identificacao"><tr><td>Matrícula:</td><td>251000000</td></tr></table>
<table id="matriculas"><tr><td class="codigo">MAT0025</td></tr></table>
<table id="horario"><tr><td><span id="2_1">---</span></td></tr></table>
<script>document.getElementById('2_1').innerHTML = 'MAT0025';</script></div></div>
"""
GRADES = """
<div id="relatorio-container"><div id="relatorio">
<h3>Relatório de Notas do(a) Aluno(a)</h3>
<div id="identificacao">Aluno(a): DISCENTE - 251000000</div>
<table class="tabelaRelatorio"><caption>2026.2</caption>
<tr><td>MAT0025</td><td>MS</td></tr></table></div></div>
"""
RELATORIOS = pytest.mark.parametrize(
    "method,action,page",
    [
        ("get_enrollment_certificate_html", _CERTIFICATE_MENU_ACTION, CERTIFICATE),
        ("get_grades_html", GRADES_MENU_ACTION, GRADES),
    ],
)


def _session(page: str) -> AsyncMock:
    session = AsyncMock()
    session.get.return_value = httpx.Response(200, text=MENU)
    session.post.return_value = httpx.Response(200, text=page)
    return session


@RELATORIOS
async def test_relatorio_sai_pronto_para_imprimir(method, action, page) -> None:
    session = _session(page)

    html = await getattr(Documents(session), method)("251000000")

    assert session.post.await_args.kwargs["data"]["jscook_action"] == action
    assert "MAT0025" in html
    assert "<script" not in html


async def test_atestado_sai_com_a_grade_preenchida() -> None:
    documents = Documents(_session(CERTIFICATE))
    html = await documents.get_enrollment_certificate_html("251000000")
    assert BeautifulSoup(html, "lxml").find(id="2_1").get_text() == "MAT0025"


@RELATORIOS
async def test_relatorio_recusa_outra_tela_ou_matricula(method, action, page) -> None:
    other = GRADES if page is CERTIFICATE else CERTIFICATE
    with pytest.raises(SigaaParseError, match="não recebido"):
        await getattr(Documents(_session(other)), method)("251000000")
    with pytest.raises(SigaaParseError, match="sem a matrícula"):
        await getattr(Documents(_session(page)), method)("252000000")


@RELATORIOS
async def test_recusa_do_sigaa_repassa_o_motivo(method, action, page) -> None:
    refusal = '<ul class="erros"><li>Sem vínculo ativo.</li></ul>'
    with pytest.raises(DocumentUnavailable, match="Sem vínculo ativo"):
        await getattr(Documents(_session(refusal)), method)("251000000")


@RELATORIOS
async def test_lista_de_erros_vazia_nao_impede_emissao(method, action, page) -> None:
    html = await getattr(
        Documents(_session('<ul class="erros"><li>   </li></ul>' + page)), method
    )("251000000")
    assert "MAT0025" in html
