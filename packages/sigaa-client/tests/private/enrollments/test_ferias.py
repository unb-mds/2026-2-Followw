import httpx
import pytest

from sigaa_client import (
    EnrollmentUnavailable,
    SessionRenewed,
    SigaaParseError,
    VacationEnrollmentClassroom,
)
from sigaa_client.private.vacation_enrollments import VacationEnrollments
from tests.fakes import FakeSession

_DASHBOARD_HTML = """
<html><body>
<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf" method="post">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente" />
  <input type="hidden" name="javax.faces.ViewState" value="j_id1" />
</form>
</body></html>
"""

_VACATION_OFFER_HTML = """
<html><body>
<table id="lista-turmas-curriculo" class="listagem">
  <caption>Turmas de Férias Abertas para período 2026.4 (3)</caption>
  <tbody>
    <tr class="periodo">
      <td colspan="8">FCTE - FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA</td>
    </tr>
    <tr class="disciplina">
      <td><a title="Ver detalhes da turma" onclick="PainelTurma.show(1631635)"><img src="/sigaa/img/graduacao/matriculas/zoom.png" alt="" /></a></td>
      <td>
        <a onclick="PainelComponente.show(180001, '#nivel_')">FGA0083 - APRENDIZADO DE MÁQUINA (60h) - Turma: 01 (2026.4)</a>
        <span>(Matrícula solicitada)</span>
      </td>
      <td>DOCENTE EXEMPLO (60h)</td>
      <td>ABERTA</td>
      <td>4M12345 4T123456</td>
      <td>FCTE - MOCAP</td>
      <td></td>
      <td>
        <a onclick="jsfcljs()"><img src="/sigaa/img/seta.gif" alt="Solicitar Matrícula" /></a>
        <a onclick="jsfcljs()"><img src="/sigaa/img/cronograma/remover.gif" alt="Remover Matrícula" /></a>
      </td>
    </tr>
    <tr class="disciplina">
      <td><a onclick="PainelTurma.show(1631149)"></a></td>
      <td><a onclick="PainelComponente.show(176664, '#nivel_')">FGA0108 - MATEMÁTICA DISCRETA 2 (60h) - Turma: 02 (2026.4)</a></td>
      <td>ANA SILVA (30h), CARLOS SOUZA (15h) e MARIA LIMA (15h)</td>
      <td>ABERTA</td>
      <td>246M234 (18/01/2027 - 10/02/2027)</td>
      <td></td>
      <td></td>
      <td><a onclick="jsfcljs()"><img src="/sigaa/img/seta.gif" alt="Solicitar Matrícula" /></a></td>
    </tr>
    <tr class="periodo">
      <td colspan="8">FCTS - CAMPUS UNB CEILÂNDIA</td>
    </tr>
    <tr class="disciplina">
      <td><a onclick="PainelTurma.show(1630913)"></a></td>
      <td><a onclick="PainelComponente.show(190037, '#nivel_')">FCE0405 - ANÁLISES TOXICOLÓGICAS (30h) - Turma: 01 (2026.4)</a></td>
      <td>BRUNO SANTOS (30h)</td>
      <td>ABERTA</td>
      <td>246M234</td>
      <td>UAC 09</td>
      <td>Essa turma está reservada para matrizes curriculares específicas</td>
      <td><img src="/sigaa/img/graduacao/matriculas/restricao_reserva.png" /></td>
    </tr>
  </tbody>
</table>
</body></html>
"""

_CLOSED_PERIOD_HTML = """
<html><body>
<ul class="erros">
  <li>Não está no período de matrícula em turma de férias.</li>
</ul>
</body></html>
"""


@pytest.mark.parametrize("polo", ["", " - Polo: MULTIPOLO"])
async def test_lista_turmas_de_ferias_com_solicitada_aberta_e_restrita(polo) -> None:
    html = _VACATION_OFFER_HTML.replace("(2026.4)</a>", f"(2026.4){polo}</a>")
    session = FakeSession(_DASHBOARD_HTML, html)
    offer = await VacationEnrollments(session).list_vacation_classrooms()

    assert offer.semester == "2026.4"
    assert len(offer.classrooms) == 3

    assert offer.classrooms[0] == VacationEnrollmentClassroom(
        sigaa_id=1631635,
        subject_sigaa_id=180001,
        subject_code="FGA0083",
        subject_name="APRENDIZADO DE MÁQUINA",
        hours=60,
        number="01",
        semester="2026.4",
        unit="FCTE - FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA",
        professors=("DOCENTE EXEMPLO",),
        status="ABERTA",
        schedule="4M12345 4T123456",
        room="FCTE - MOCAP",
        requested=True,
        can_enroll=False,
        can_remove=True,
        restriction=None,
    )

    second = offer.classrooms[1]
    assert second.professors == ("ANA SILVA", "CARLOS SOUZA", "MARIA LIMA")
    assert second.room is None
    assert second.requested is False
    assert second.can_enroll is True
    assert second.can_remove is False

    third = offer.classrooms[2]
    assert third.unit == "FCTS - CAMPUS UNB CEILÂNDIA"
    assert third.can_enroll is False
    assert third.requested is False
    assert third.restriction == (
        "Essa turma está reservada para matrizes curriculares específicas"
    )


async def test_turmas_de_ferias_fora_do_periodo_levanta_indisponivel() -> None:
    session = FakeSession(_DASHBOARD_HTML, _CLOSED_PERIOD_HTML)
    with pytest.raises(EnrollmentUnavailable, match="período de matrícula"):
        await VacationEnrollments(session).list_vacation_classrooms()


async def test_turmas_de_ferias_sem_tabela_levanta_erro_de_parse() -> None:
    session = FakeSession(_DASHBOARD_HTML, "<html><body><p>vazio</p></body></html>")
    with pytest.raises(SigaaParseError, match="Tabela de turmas de férias"):
        await VacationEnrollments(session).list_vacation_classrooms()


async def test_turmas_de_ferias_tenta_novamente_apos_renovacao_de_sessao() -> None:
    class RenewingSession(FakeSession):
        def __init__(self) -> None:
            super().__init__(_DASHBOARD_HTML, _VACATION_OFFER_HTML)
            self.posts = 0

        async def post(
            self, url: str, data: dict[str, str], **_: object
        ) -> httpx.Response:
            self.posts += 1
            if self.posts == 1:
                raise SessionRenewed("renovada")
            return await super().post(url, data)

    session = RenewingSession()
    offer = await VacationEnrollments(session).list_vacation_classrooms()
    assert session.posts == 2
    assert offer.semester == "2026.4"


async def test_turmas_de_ferias_le_tabela_sem_tbody() -> None:
    sem_tbody = _VACATION_OFFER_HTML.replace("<tbody>", "").replace("</tbody>", "")
    session = FakeSession(_DASHBOARD_HTML, sem_tbody)
    offer = await VacationEnrollments(session).list_vacation_classrooms()

    assert offer.semester == "2026.4"
    assert len(offer.classrooms) == 3
