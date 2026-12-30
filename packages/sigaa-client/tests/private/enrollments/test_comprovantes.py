import pytest

from sigaa_client import (
    EnrollmentNotFound,
    EnrollmentProcessing,
    EnrollmentReceiptClassroom,
    EnrollmentUnavailable,
    SigaaParseError,
    VacationEnrollmentReceiptClassroom,
)
from sigaa_client.private.enrollments import Enrollments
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

_REGULAR_RECEIPT_HTML = """
<html><body>
<h3>Comprovante de Solicitação de Matrícula N° 432199</h3>
<h4>Período 2026.2</h4>
<table class="listagem">
  <tbody>
    <tr>
      <td>FGA0312 - MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE - 60h</td>
      <td>Turma 01</td>
      <td>FCTE - S1 / MOCAP</td>
      <td><a href="#" onclick="window.open('/sigaa/relatorioProcessamento?idTurma=1619025','resultado');">DEFERIDA</a></td>
    </tr>
    <tr>
      <td>IFD0171 - FISICA 1 - 60h (REMATRICULA)</td>
      <td>Turma 16</td>
      <td>FCTE - S4 / S2</td>
      <td><a href="#" onclick="window.open('/sigaa/relatorioProcessamento?idTurma=1614488&rematricula=true','resultado');">AGUARDANDO PROCESSAMENTO</a></td>
    </tr>
  </tbody>
</table>
</body></html>
"""

_VACATION_RECEIPT_HTML = """
<html><body>
<h3>Atestado de Matrícula</h3>
<table id="identificacao">
  <tr>
    <td>Período Letivo:</td>
    <td>2026.4 (11/01/2027 à 17/02/2027)</td>
    <td>Nível:</td>
    <td>GRADUAÇÃO</td>
  </tr>
</table>
<table id="matriculas">
  <tr>
    <th>Cód.</th>
    <th>Componentes Curriculares/Docentes</th>
    <th>Turma</th>
    <th>Status</th>
    <th>Horário</th>
  </tr>
  <tr>
    <td>FGA0083</td>
    <td>
      <span class="componente"> APRENDIZADO DE MÁQUINA </span>
      <span class="docente">DOCENTE EXEMPLO</span>
      <span class="tipoComponente"><b>Tipo:</b> DISCIPLINA</span>
      <span class="local"><b>Local:</b> FCTE - MOCAP</span>
    </td>
    <td>01</td>
    <td>EM ESPERA</td>
    <td>4M12345 4T123456</td>
  </tr>
</table>
<p>Para verificar a autenticidade acesse o portal informando o código de verificação 6e016f58e7</p>
</body></html>
"""

_UNAVAILABLE_HTML = """
<html><body>
<ul class="erros">
  <li>O discente selecionado não possui solicitações de matrícula.</li>
</ul>
</body></html>
"""


async def test_le_comprovante_de_solicitacao_de_matricula_regular() -> None:
    session = FakeSession(_DASHBOARD_HTML, _REGULAR_RECEIPT_HTML)
    receipt = await Enrollments(session).get_enrollment_receipt()

    assert receipt.number == "432199"
    assert receipt.semester == "2026.2"
    assert receipt.classrooms == (
        EnrollmentReceiptClassroom(
            classroom_sigaa_id=1619025,
            subject_code="FGA0312",
            subject_name="MÉTODOS DE DESENVOLVIMENTO DE SOFTWARE",
            hours=60,
            number="01",
            room="FCTE - S1 / MOCAP",
            status="DEFERIDA",
            re_enrollment=False,
        ),
        EnrollmentReceiptClassroom(
            classroom_sigaa_id=1614488,
            subject_code="IFD0171",
            subject_name="FISICA 1",
            hours=60,
            number="16",
            room="FCTE - S4 / S2",
            status="AGUARDANDO PROCESSAMENTO",
            re_enrollment=True,
        ),
    )


@pytest.mark.parametrize("coluna_inicial", ["", "<td>Polo A</td>"])
async def test_le_comprovante_de_matricula_de_ferias(coluna_inicial: str) -> None:
    html = _VACATION_RECEIPT_HTML.replace("<td>FGA0083", f"{coluna_inicial}<td>FGA0083")
    session = FakeSession(_DASHBOARD_HTML, html)
    receipt = await VacationEnrollments(session).get_vacation_enrollment_receipt()

    assert receipt.semester == "2026.4"
    assert receipt.verification_code == "6e016f58e7"
    assert receipt.classrooms == (
        VacationEnrollmentReceiptClassroom(
            subject_code="FGA0083",
            subject_name="APRENDIZADO DE MÁQUINA",
            number="01",
            status="EM ESPERA",
            schedule="4M12345 4T123456",
            room="FCTE - MOCAP",
            professors=("DOCENTE EXEMPLO",),
            component_type="DISCIPLINA",
        ),
    )


async def test_comprovante_indisponivel_levanta_excecao() -> None:
    session = FakeSession(_DASHBOARD_HTML, _UNAVAILABLE_HTML)
    with pytest.raises(EnrollmentNotFound, match="não possui solicitações"):
        await Enrollments(session).get_enrollment_receipt()


@pytest.mark.parametrize(
    ("aviso", "erro"),
    [
        (
            (
                "O discente selecionado não possui matrículas em componentes do "
                "período de férias vigente."
            ),
            EnrollmentNotFound,
        ),
        (
            (
                "Não é possível emitir o comprovante no momento. "
                "Por favor aguarde até o fim do processamento das matrículas."
            ),
            EnrollmentProcessing,
        ),
        ("Serviço temporariamente indisponível.", EnrollmentUnavailable),
        ("Não está no período de matrícula em turma de férias.", EnrollmentUnavailable),
    ],
)
async def test_distingue_ausencia_de_matricula_de_falha_na_consulta(aviso, erro):
    session = FakeSession(_DASHBOARD_HTML, f'<ul class="erros"><li>{aviso}</li></ul>')
    with pytest.raises(EnrollmentUnavailable) as exc:
        await VacationEnrollments(session).get_vacation_enrollment_receipt()
    assert type(exc.value) is erro


async def test_comprovante_de_ferias_sem_identificacao_levanta_erro_de_parse() -> None:
    session = FakeSession(_DASHBOARD_HTML, "<html><body><p>vazio</p></body></html>")
    with pytest.raises(SigaaParseError, match="Tabela de identificação"):
        await VacationEnrollments(session).get_vacation_enrollment_receipt()


async def test_comprovante_regular_le_tabela_sem_tbody() -> None:
    sem_tbody = _REGULAR_RECEIPT_HTML.replace("<tbody>", "").replace("</tbody>", "")
    session = FakeSession(_DASHBOARD_HTML, sem_tbody)
    receipt = await Enrollments(session).get_enrollment_receipt()

    assert receipt.number == "432199"
    assert len(receipt.classrooms) == 2
