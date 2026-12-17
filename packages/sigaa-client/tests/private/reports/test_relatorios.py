from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import DocumentUnavailable, SigaaParseError
from sigaa_client.config import SIGAA_CHARSET
from sigaa_client.private import reports
from sigaa_client.private.documents import _ENROLLMENT_MENU_ACTION, Documents
from sigaa_client.private.reports import prepare_enrollment, prepare_grades

from .helpers import ENROLLMENT, GRADES, PAGE


@pytest.mark.parametrize("doctype", ["", "<!DOCTYPE html>"])
async def test_notas_preservam_modo_e_tabela_sem_recursos_externos(session, doctype):
    html = await prepare_grades(session, doctype + GRADES, "111")
    assert html.startswith("<!DOCTYPE") == bool(doctype)
    assert "margin: 10mm" in html and "Cálculo" in html and "MS" in html
    assert "externo.invalid" not in html and "segredo" not in html
    assert "onload" not in html and "color: red" in html
    assert "expression(" not in html
    assert html.count("data:image/gif;base64,") == 2
    assert 'href="#"' in html


async def test_estilo_ativo_perigoso_continua_bloqueado_apos_comentario(session):
    style = "<style>p { /* largura */ width: expression(document.body.clientWidth); }</style>"
    with pytest.raises(SigaaParseError, match="Estilo não permitido"):
        await prepare_grades(
            session, GRADES.replace("</head>", style + "</head>"), "111"
        )
    session.get_static.assert_not_called()


async def test_atestado_preenche_grade_sem_executar_script(session):
    html = await prepare_enrollment(session, ENROLLMENT, "111")
    assert "margin: 10mm" in html and "abc1234567" in html
    assert "<script" not in html
    assert BeautifulSoup(html, "lxml").find(id="2_1").text == "MAT1"


async def test_atestado_mapeia_ids_nao_sequenciais_por_horario_da_linha(session):
    html = PAGE.format("""
    <h3>Atestado de Matrícula</h3>
    <div id="identificacao">Matrícula: 111</div>
    <table id="matriculas"><tr><td class="codigo">MAT1</td><td>Cálculo</td>
    <td class="turma">A</td><td class="status">Matriculado</td>
    <td class="horario">2T6 4N4</td></tr></table>
    Turmas matriculadas: 1
    <table id="horario">
      <tr><td>18:00 - 18:55</td><td><span id="2_99">---</span></td><td><span id="4_99">---</span></td></tr>
      <tr><td>21:40 - 22:30</td><td><span id="2_2150119">---</span></td><td><span id="4_2150119">---</span></td></tr>
    </table>
    <script>
      document.getElementById('2_99').innerHTML = 'MAT1';
      let elem = document.getElementById('4_2150119');
      if (elem) elem.innerHTML = 'MAT1';
    </script>
    <div id="autenticacao">Código de verificação: abc1234567</div>
    """)
    soup = BeautifulSoup(await prepare_enrollment(session, html, "111"), "lxml")
    assert soup.find(id="2_99").text == "MAT1"
    assert soup.find(id="4_2150119").text == "MAT1"


async def test_atestado_ignora_impressao_no_mesmo_script_da_grade(session):
    html = ENROLLMENT.replace("<script>", "<script>print();").replace(
        "</script>", "window.print();</script>"
    )
    result = await prepare_enrollment(session, html, "111")
    assert "<script" not in result
    assert BeautifulSoup(result, "lxml").find(id="2_1").text == "MAT1"


async def test_atestado_empilha_disciplinas_simultaneas_e_aceita_variacoes_js(session):
    html = PAGE.format("""
    <h3>Atestado de Matrícula</h3>
    <div id="identificacao">Matrícula: 111</div>
    <table id="matriculas">
      <tr><td class="codigo">MAT1</td><td>Cálculo</td><td class="turma">A</td>
      <td class="status">Matriculado</td><td class="horario">2M1</td></tr>
      <tr><td class="codigo">FIS1</td><td>Física</td><td class="turma">B</td>
      <td class="status">Matriculado</td><td class="horario">2M1</td></tr>
      <tr><td class="codigo">CIC1</td><td>Algoritmos</td><td class="turma">C</td>
      <td class="status">Matriculado</td><td class="horario">2M1</td></tr>
      <tr><td class="codigo">EST1</td><td>Estágio</td><td class="turma">D</td>
      <td class="status">Matriculado</td><td class="horario">A definir</td></tr>
    </table>
    Turmas matriculadas: 4
    <table id="horario"><tr><th>08:00 - 08:55</th><td id="2_1">---</td></tr></table>
    <script>
      // elem.innerHTML comentado não quebra a leitura
      document.getElementById('2_1').innerHTML = 'MAT1';
      elem = document.getElementById('2_1');
      if (elem) elem.innerHTML += ', FIS1';
      var elem = document.getElementById('2_1');
      if (elem) { elem.innerHTML = elem.innerHTML == '---' ? 'CIC1' : elem.innerHTML + '<br/>' + 'CIC1'; }
    </script>
    <script>window.print(); var elem = document.getElementById('outro'); elem.innerHTML = 'ok';</script>
    <div id="autenticacao">Código de verificação: abc1234567</div>
    """)
    soup = BeautifulSoup(await prepare_enrollment(session, html, "111"), "lxml")
    assert [tag.name for tag in soup.find(id="2_1").find_all("br")] == ["br", "br"]
    assert soup.find(id="2_1").get_text(" ", strip=True) == "MAT1 FIS1 CIC1"


async def test_atestado_aceita_tabela_vazia_com_colspan_quando_total_e_zero(session):
    html = PAGE.format("""
    <h3>Atestado de Matrícula</h3>
    <div id="identificacao">Matrícula: 111</div>
    <table id="matriculas"><tr><td colspan="5">Nenhuma turma</td></tr></table>
    Turmas matriculadas: 0
    <div id="autenticacao">Código de verificação: abc1234567</div>
    """)
    assert "abc1234567" in await prepare_enrollment(session, html, "111")


@pytest.mark.parametrize(
    "html",
    [
        ENROLLMENT.replace("111", "222"),
        ENROLLMENT.replace("abc1234567", ""),
        ENROLLMENT.replace(
            '<div id="autenticacao">', '<div id="autenticacao" class="naoImprimir">'
        ),
        ENROLLMENT.replace(
            '<div id="relatorio-rodape">SIGAA</div>',
            '<div id="relatorio-rodape"><style>p{color:red}</style></div>',
        ),
        ENROLLMENT.replace("matriculadas: 1", "matriculadas: 2"),
        ENROLLMENT.replace("'MAT1'", "'OUTRA'"),
        ENROLLMENT.replace("elem.innerHTML", "elem.innerText"),
        ENROLLMENT.replace("2M1", "24M1"),
        ENROLLMENT.replace("2M1", "2M9"),
        ENROLLMENT.replace(
            '<td id="2_1">---</td>', '<td id="2_1">---</td><td id="4_2">---</td>'
        ),
        ENROLLMENT.replace(
            '<tr><td>08:00 - 08:55</td><td id="2_1">---</td></tr>',
            '<tr><td>08:00 - 08:55</td><td id="2_1">---</td></tr>'
            '<tr><td>08:00 - 08:55</td><td id="2_2">---</td></tr>',
        ),
        ENROLLMENT.replace(
            '<td id="2_1">---</td>', '<td id="2_1">---</td><td id="3_1">---</td>'
        ).replace(
            "</script>",
            " document.getElementById('3_1').innerHTML = 'MAT1';</script>",
        ),
        ENROLLMENT.replace("2M1", "A definir"),
        ENROLLMENT.replace(
            "<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>",
            '<script class="naoImprimir">document.getElementById("2_1").innerHTML = "MAT1";</script>',
        ),
        ENROLLMENT.replace(
            "<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>",
            '<script class="voltar">document.getElementById("2_1").innerHTML = "MAT1";</script>',
        ),
        ENROLLMENT.replace(
            "<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>",
            '<div class="naoImprimir"><script>document.getElementById("2_1").innerHTML = "MAT1";</script></div>',
        ),
        ENROLLMENT.replace(
            "<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>",
            '<template><script>document.getElementById("2_1").innerHTML = "MAT1";</script></template>',
        ),
        ENROLLMENT.replace("relatorio-rodape", "outro"),
        ENROLLMENT.replace("/shared/css/ufrn_relatorio.css", "https://[invalido"),
        ENROLLMENT.replace(
            "/shared/img/instituicao/ufrn.gif", "https://externo.invalid/logo"
        ),
        '<input type="password">',
        '<form action="/cas/login"></form>',
        "<html><body>Sua sessão expirada, entre novamente.</body></html>",
    ],
)
async def test_atestado_invalido_nao_emite(session, html):
    with pytest.raises(SigaaParseError):
        await prepare_enrollment(session, html, "111")
    session.get_static.assert_not_called()


@pytest.mark.parametrize("preenche_espera", [True, False])
async def test_atestado_permite_horario_opcional_em_espera_mas_barra_divergente(
    session, preenche_espera
):
    extra = (
        "document.getElementById('3_1').innerHTML = 'FIS1';" if preenche_espera else ""
    )
    html = PAGE.format(f"""
    <h3>Atestado de Matrícula</h3>
    <div id="identificacao">Matrícula: 111</div>
    <table id="matriculas">
      <tr><td class="codigo">MAT1</td><td>Cálculo</td><td class="turma">A</td>
      <td class="status">Matriculado</td><td class="horario">2M1</td></tr>
      <tr><td class="codigo">FIS1</td><td>Física</td><td class="turma">B</td>
      <td class="status">Em espera</td><td class="horario">3M1</td></tr>
      <tr><td class="codigo">QUI1</td><td>Química</td><td class="turma">C</td>
      <td class="status">Em espera</td><td class="horario">2N1</td></tr>
    </table>
    Turmas matriculadas: 3
    <table id="horario">
      <tr><td>08:00 - 08:55</td><td id="2_1">---</td><td id="3_1">---</td><td id="4_1">---</td></tr>
    </table>
    <script>document.getElementById('2_1').innerHTML = 'MAT1'; {extra}</script>
    <div id="autenticacao">Código de verificação: abc1234567</div>
    """)
    soup = BeautifulSoup(await prepare_enrollment(session, html, "111"), "lxml")
    assert soup.find(id="3_1").text == ("FIS1" if preenche_espera else "---")

    divergente = html.replace(
        "</script>", " document.getElementById('4_1').innerHTML = 'FIS1';</script>"
    )
    with pytest.raises(SigaaParseError, match="horário divergente"):
        await prepare_enrollment(session, divergente, "111")


async def test_atestado_rejeita_html_acima_do_limite(session, monkeypatch):
    monkeypatch.setattr(reports, "_MAX_HTML_CHARS", 100)
    with pytest.raises(SigaaParseError, match="excede o tamanho"):
        await prepare_enrollment(session, ENROLLMENT, "111")
    session.get_static.assert_not_called()


async def test_preserva_mensagem_real_de_recusa_deduplicada(session):
    html = (
        '<ul class="erros"><li>Sem vínculo ativo.</li>'
        "<li>Sem vínculo ativo.</li></ul>"
        '<div class="mensagemErro">Procure a SAA.</div>'
    )
    with pytest.raises(DocumentUnavailable) as error:
        await prepare_grades(session, html, "111")
    assert str(error.value) == "Sem vínculo ativo. Procure a SAA."
    session.get_static.assert_not_called()


async def test_notas_sem_resultado_ou_titulo_inesperado_nao_emitem(session):
    with pytest.raises(SigaaParseError):
        await prepare_grades(session, GRADES.replace("<td>MS</td>", ""), "111")
    with pytest.raises(SigaaParseError):
        await prepare_grades(
            session, GRADES.replace("Relatório de Notas do(a) Aluno(a)", "Outro"), "111"
        )


async def test_documents_usa_acao_unb_e_decodifica_iso_sem_charset(session):
    menu = (
        '<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf">'
        '<input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente">'
        '<input type="hidden" name="jscook_action">'
        '<input type="hidden" name="javax.faces.ViewState" value="VS1"></form>'
    )
    session.get = AsyncMock(return_value=httpx.Response(200, text=menu))
    session.post = AsyncMock(
        return_value=httpx.Response(
            200,
            content=ENROLLMENT.encode(SIGAA_CHARSET),
            headers={"Content-Type": "text/html"},
        )
    )
    assert "atestadoMatriculaUnb" in _ENROLLMENT_MENU_ACTION
    html = await Documents(session).get_enrollment_certificate_html("111")
    assert "Cálculo" in html
    assert (
        session.post.await_args.kwargs["data"]["jscook_action"]
        == _ENROLLMENT_MENU_ACTION
    )
