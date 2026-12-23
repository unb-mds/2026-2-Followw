import pytest
from bs4 import BeautifulSoup

from sigaa_client import EnrollmentUnavailable, SigaaParseError
from sigaa_client.private.enrollments import Enrollments
from sigaa_client.private.vacation_enrollments import VacationEnrollments
from tests.fakes import FakeSession

from .helpers import _DASHBOARD_HTML, _rejection

REGULAR = """
<html><body><div id="relatorio-container">
<div id="relatorio-cabecalho">Emitido em 22/12/2026</div>
<div id="relatorio">
  <h3>Comprovante de Solicitação de Matrícula N° 432199</h3>
  <h4>Período 2026.2</h4>
  <table class="visualizacao"><tr><th>Matrícula:</th><td>251000000</td></tr></table>
  <table class="listagem"><caption>Turmas selecionadas</caption><tbody><tr>
    <td>FGA0312 - MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE - 60h</td>
    <td>Turma 01</td><td>FCTE - S1</td>
    <td style="color:#229"><a href="#" onclick="window.open('/x?idTurma=1')">DEFERIDA</a></td>
  </tr></tbody></table>
  <center>Código de Verificação: 90d5f3612f</center>
</div></div></body></html>
"""

VACATION = """
<html><body><div id="relatorio-container">
<div id="relatorio-cabecalho">
  <div id="ufrn"><img src="/shared/img/instituicao/ufrn.gif" height="40"><br>
    <a href="/sigaa/">Portal Discente</a></div>
  <div id="sinfo"><img src="/shared/img/instituicao/sinfo.gif" height="50"></div>
  <div id="texto">Universidade de Brasília<br>Emitido em 22/12/2026</div>
  <div class="clear"></div>
</div>
<div id="relatorio">
  <h3>Atestado de Matrícula</h3>
  <table id="identificacao">
    <tr><td>Período Letivo:</td><td>2026.4 (11/01/2027 à 17/02/2027)</td></tr>
    <tr><td>Matrícula:</td><td>251000000</td></tr>
  </table>
  <table id="matriculas">
    <tr><th>Cód.</th><th>Componentes</th><th>Turma</th><th>Status</th><th>Horário</th></tr>
    <tr>
      <td class="codigo">FGA0083</td>
      <td><span class="componente">APRENDIZADO DE MÁQUINA</span>
        <span class="docente">DOCENTE EXEMPLO</span></td>
      <td class="turma">01</td><td class="status">EM ESPERA</td><td class="horario">4M12</td>
    </tr>
  </table>
  <table id="horario">
    <tr><td>08:00 - 08:55</td><td><span id="4_1">---</span></td></tr>
    <tr><td>08:55 - 09:50</td><td><span id="4_2">---</span></td></tr>
  </table>
  <script>
    var elem = document.getElementById('4_1'); if (elem) elem.innerHTML = 'FGA0083';
    var elem = document.getElementById('4_2'); if (elem) elem.innerHTML = 'FGA0083';
  </script>
  <div id="autenticacao"><h4>Autenticação</h4>código de verificação <span>6e016f58e7</span></div>
</div>
<div id="relatorio-rodape"><p>SIGAA | STI - app04.sigaa04</p></div>
</div></body></html>
"""


async def test_comprovante_regular_sai_pronto_para_imprimir() -> None:
    session = FakeSession(_DASHBOARD_HTML, REGULAR)

    html = await Enrollments(session).get_enrollment_receipt_html("251000000")

    text = BeautifulSoup(html, "lxml").get_text(" ")
    assert "N° 432199" in text
    assert "DEFERIDA" in text
    assert "90d5f3612f" in text
    assert "window.open" not in html


async def test_comprovante_de_ferias_sai_com_a_grade_preenchida() -> None:
    session = FakeSession(_DASHBOARD_HTML, VACATION)

    html = await VacationEnrollments(session).get_vacation_enrollment_receipt_html(
        "251000000"
    )

    doc = BeautifulSoup(html, "lxml")
    assert "6e016f58e7" in doc.get_text()
    assert [cell.get_text() for cell in doc.select("#horario span")] == ["FGA0083"] * 2


async def test_portal_discente_mantem_azul_e_negrito_sem_link() -> None:
    session = FakeSession(_DASHBOARD_HTML, VACATION)
    html = await VacationEnrollments(session).get_vacation_enrollment_receipt_html(
        "251000000"
    )

    doc = BeautifulSoup(html, "lxml")
    portal = doc.select_one("#relatorio-cabecalho #ufrn")
    assert portal.get_text(strip=True) == "Portal Discente"
    assert portal.find("a") is None
    regra = doc.style.string.split("#relatorio-cabecalho #ufrn {", 1)[1].split("}", 1)[
        0
    ]
    assert "color: #003395" in regra
    assert "font-weight: bold" in regra


async def test_ajuste_do_rodape_preserva_servidor_e_so_se_aplica_ao_atestado() -> None:
    session = FakeSession(_DASHBOARD_HTML, VACATION)
    html = await VacationEnrollments(session).get_vacation_enrollment_receipt_html(
        "251000000"
    )
    doc = BeautifulSoup(html, "lxml")
    assert (
        doc.select_one("#relatorio-rodape > p").get_text()
        == "SIGAA | STI - app04.sigaa04"
    )
    ajuste = "#relatorio-rodape > * { position: relative; top: -2px; }"
    assert ajuste in doc.style.string

    regular = Enrollments(FakeSession(_DASHBOARD_HTML, REGULAR))
    assert ajuste not in await regular.get_enrollment_receipt_html("251000000")


async def test_tela_que_nao_e_o_comprovante_levanta_erro_de_parse() -> None:
    outra = REGULAR.replace("Comprovante de Solicitação de Matrícula", "Outra tela")
    session = FakeSession(_DASHBOARD_HTML, outra)

    with pytest.raises(SigaaParseError, match="Número do comprovante"):
        await Enrollments(session).get_enrollment_receipt_html("251000000")


async def test_recusa_do_sigaa_chega_como_comprovante_indisponivel() -> None:
    session = FakeSession(_DASHBOARD_HTML, _rejection("Sem matrículas no período."))

    with pytest.raises(EnrollmentUnavailable, match="Sem matrículas"):
        await VacationEnrollments(session).get_vacation_enrollment_receipt_html(
            "251000000"
        )
