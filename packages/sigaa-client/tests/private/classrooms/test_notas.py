import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import (
    ClassroomGrade,
    Grade,
    GradesUnavailable,
    SessionExpired,
    SigaaClient,
)
from sigaa_client.config import DASHBOARD_PATH
from sigaa_client.exceptions import SigaaParseError
from sigaa_client.private.classrooms import Classrooms
from sigaa_client.private.grades import _parse_grades

from ...fakes import CREDENTIALS, FakeSession, FakeSigaa

GRADES = """
<html><body><div id="relatorio">
<h3>Relatório de Notas do(a) Aluno(a)</h3>
<table class="tabelaRelatorio">
<caption>2026.2</caption>
<thead><tr>
  <th>Código</th><th>Disciplina</th><th>Nota 1</th>
  <th>Resultado</th><th>Faltas</th><th>Situação</th>
</tr></thead>
<tbody>
  <tr class="linhaPar linha">
    <td>FGA0146</td><td>ESTRUTURAS DE DADOS 1</td>
    <td>MM</td><td>MS</td><td>0</td><td>APROVADO(A)</td>
  </tr>
  <tr class="linhaImpar linha">
    <td>FGA0158</td><td>ORIENTAÇÃO A OBJETOS</td>
    <td>--</td><td>0</td><td>--</td>
  </tr>
</tbody>
</table>
<table class="tabelaRelatorio">
<caption>2025.2</caption>
<thead><tr>
  <th>Código</th><th>Disciplina</th><th>Nota 1</th>
  <th>Resultado</th><th>Faltas</th><th>Situação</th>
</tr></thead>
<tbody><tr class="linhaPar linha">
  <td>FGA0146</td><td>ESTRUTURAS DE DADOS 1</td>
  <td>MI</td><td>MI</td><td>0</td><td>REPROVADO(A)</td>
</tr></tbody></table>
</div></body></html>
"""

GRADES_MENU = """
<form id="menu:form_menu_discente" name="menu:form_menu_discente"
      action="/sigaa/portais/discente/discente.jsf">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente"/>
  <input type="hidden" name="id" value="123456"/>
  <input type="hidden" name="jscook_action" value=""/>
  <input type="hidden" name="javax.faces.ViewState" value="j_id2"/>
</form>
"""


@pytest.mark.parametrize(
    "page", ["<html></html>", GRADES_MENU.replace("javax.faces.ViewState", "ausente")]
)
async def test_notas_acusam_menu_ou_viewstate_ausente_antes_do_postback(page):
    session = FakeSession(page, GRADES)

    with pytest.raises(SigaaParseError):
        await Classrooms(session).list_grades()  # type: ignore[arg-type]

    assert session.payload == {}


def test_notas_trazem_todos_os_semestres_e_mencoes_do_resultado():
    assert _parse_grades(BeautifulSoup(GRADES, "lxml")) == [
        ClassroomGrade(subject_code="FGA0146", semester="2026.2", grade=Grade.MS),
        ClassroomGrade(subject_code="FGA0158", semester="2026.2"),
        ClassroomGrade(subject_code="FGA0146", semester="2025.2", grade=Grade.MI),
    ]


def test_mencao_diz_se_o_aluno_foi_aprovado():
    assert {grade for grade in Grade if grade.approved} == {
        Grade.SS,
        Grade.MS,
        Grade.MM,
    }


def test_unidade_com_varias_avaliacoes_nao_desloca_o_resultado():
    pagina = GRADES.replace("<th>Nota 1", '<th colspan="2">Nota 1').replace(
        "<td>MM</td>", "<td>8.0</td><td>MM</td>"
    )

    assert _parse_grades(BeautifulSoup(pagina, "lxml"))[0].grade == Grade.MS


@pytest.mark.parametrize("resultado", ["", "-", "--"])
def test_notas_sem_resultado_vem_none(resultado):
    pagina = GRADES.replace("<td>MS</td>", f"<td>{resultado}</td>")
    assert _parse_grades(BeautifulSoup(pagina, "lxml"))[0].grade is None


def _notas_repetidas(*resultados: str) -> BeautifulSoup:
    linhas = "".join(
        f"<tr><td>FGA0146</td><td>ESTRUTURAS DE DADOS 1</td>"
        f"<td>{resultado}</td><td>0</td><td>APROVADO(A)</td></tr>"
        for resultado in resultados
    )
    inicio = GRADES.index('<tr class="linhaPar linha">')
    fim = GRADES.index("</tr>", inicio) + len("</tr>")
    return BeautifulSoup(GRADES[:inicio] + linhas + GRADES[fim:], "lxml")


@pytest.mark.parametrize("resultado", ["-", "MS"])
def test_notas_repetidas_com_o_mesmo_resultado_aparecem_uma_vez(resultado):
    assert _parse_grades(_notas_repetidas(resultado, resultado)) == _parse_grades(
        _notas_repetidas(resultado)
    )


@pytest.mark.parametrize("resultados", [("MS", "SS"), ("SS", "MS", "MS"), ("MS", "-")])
def test_conflito_informa_resultados_so_no_semestre_ambiguo(resultados):
    assert _parse_grades(_notas_repetidas(*resultados)) == [
        ClassroomGrade(
            subject_code="FGA0146",
            semester="2026.2",
            conflicting_grades=frozenset(
                Grade(r) if r != "-" else None for r in resultados
            ),
        ),
        ClassroomGrade(subject_code="FGA0158", semester="2026.2"),
        ClassroomGrade(subject_code="FGA0146", semester="2025.2", grade=Grade.MI),
    ]


def test_relatorio_sem_disciplinas_retorna_lista_vazia():
    assert (
        _parse_grades(
            BeautifulSoup("<h3>Relatório de Notas do(a) Aluno(a)</h3>", "lxml")
        )
        == []
    )


@pytest.mark.parametrize(
    "pagina",
    [
        GRADES.replace("MS", "XX"),
        GRADES.replace("Resultado", "Média"),
        GRADES.replace("Código", "ID"),
        GRADES.replace("2026.2", "2026-2"),
        GRADES.replace("<td>MM</td><td>MS</td><td>0</td>", ""),
        GRADES.replace("FGA0158", "FGA0146"),
        GRADES.replace("<td>FGA0158</td>", "<td></td>"),
        "<html><body><div id='painel-erros'>Outro aviso</div></body></html>",
    ],
)
def test_notas_fora_do_formato_sao_barulhentas(pagina):
    with pytest.raises(SigaaParseError):
        _parse_grades(BeautifulSoup(pagina, "lxml"))


def test_notas_indisponiveis_no_processamento_de_matriculas():
    pagina = (
        '<div id="painel-erros"><ul class="erros">'
        "<li>N&#227;o &#233; poss&#237;vel consultar suas notas no momento. "
        "Por favor aguarde at&#233; o fim do processamento das matr&#237;culas.</li>"
        "</ul></div>"
    )
    with pytest.raises(GradesUnavailable, match="indisponível"):
        _parse_grades(BeautifulSoup(pagina, "lxml"))


def test_notas_pos_graduacao_derivam_semestre_do_mes_inicial():
    pagina = """
    <html><body><div id="relatorio">
    <h3>Relatório de Notas do(a) Aluno(a)</h3>
    <table class="tabelaRelatorio">
    <thead><tr>
      <th>Inicio</th><th>Fim</th><th>Código</th><th>Disciplina</th>
      <th>Resultado</th><th>Faltas</th><th>Situação</th>
    </tr></thead>
    <tbody>
      <tr>
        <td>8/2026</td><td>12/2026</td><td>PPGSA2903</td><td>BIOLOGIA</td>
        <td>SS</td><td>0</td><td>APROVADO(A)</td>
      </tr>
      <tr>
        <td>3/2026</td><td>7/2026</td><td>PPGCDC0128</td><td>NEURO</td>
        <td>MS</td><td>5</td><td>APROVADO(A)</td>
      </tr>
      <tr>
        <td>8/2026</td><td>--</td><td>PPGDSGN0055</td><td>EXAME</td>
        <td>-</td><td>0</td><td>MATRICULADO(A)</td>
      </tr>
    </tbody>
    </table>
    </div></body></html>
    """
    assert _parse_grades(BeautifulSoup(pagina, "lxml")) == [
        ClassroomGrade(subject_code="PPGSA2903", semester="2026.2", grade=Grade.SS),
        ClassroomGrade(subject_code="PPGCDC0128", semester="2026.1", grade=Grade.MS),
        ClassroomGrade(subject_code="PPGDSGN0055", semester="2026.2"),
    ]

    anterior = BeautifulSoup(pagina.replace("2026", "2023"), "lxml")
    assert [item.semester for item in _parse_grades(anterior)] == [
        "2023.2",
        "2023.1",
        "2023.2",
    ]
    with pytest.raises(SigaaParseError):
        _parse_grades(BeautifulSoup(pagina.replace("8/2026", "13/2026"), "lxml"))


class GradesSigaa:
    """Simula o CAS e expira a sessão entre o portal e o postback de notas."""

    def __init__(self, *, expire: bool = False, always_expire: bool = False) -> None:
        self.auth = FakeSigaa()
        self.auth.valid_tokens.add("vivo")
        self.expire = expire
        self.always_expire = always_expire
        self.gets = 0
        self.payloads: list[dict[str, str]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.path != DASHBOARD_PATH:
            return self.auth(request)
        if request.method == "GET":
            self.gets += 1
            return httpx.Response(
                200, text=GRADES_MENU.replace("j_id2", f"j_id{self.gets}")
            )
        self.payloads.append(dict(httpx.QueryParams(request.content.decode())))
        if self.expire:
            self.expire = self.always_expire
            self.auth.valid_tokens.clear()
            return httpx.Response(302, headers={"location": "/sigaa/verTelaLogin.do"})
        return httpx.Response(200, text=GRADES)


@pytest.mark.parametrize("expire", [False, True])
async def test_notas_abrem_pelo_menu_e_refazem_postback_depois_de_relogin(expire):
    sigaa = GradesSigaa(expire=expire)
    async with SigaaClient(
        CREDENTIALS, session_token="vivo", transport=httpx.MockTransport(sigaa)
    ) as client:
        grades = await client.classrooms.list_grades()

    assert len(grades) == 3
    assert len(sigaa.payloads) == 1 + expire
    assert sigaa.auth.logins == int(expire)
    for payload in sigaa.payloads:
        assert payload["menu:form_menu_discente"] == "menu:form_menu_discente"
        assert payload["id"] == "123456"
        assert payload["jscook_action"] == (
            "menu_form_menu_discente_discente_menu:A]#{ relatorioNotasAluno.gerarRelatorio }"
        )
    assert len({p["javax.faces.ViewState"] for p in sigaa.payloads}) == len(
        sigaa.payloads
    )


async def test_notas_nao_tentam_relogin_indefinidamente():
    sigaa = GradesSigaa(expire=True, always_expire=True)
    async with SigaaClient(
        CREDENTIALS, session_token="vivo", transport=httpx.MockTransport(sigaa)
    ) as client:
        with pytest.raises(SessionExpired):
            await client.classrooms.list_grades()
    assert len(sigaa.payloads) == 2
    assert sigaa.auth.logins == 1
