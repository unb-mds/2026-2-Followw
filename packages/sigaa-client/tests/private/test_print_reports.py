from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import DocumentUnavailable, SessionRenewed, SigaaParseError
from sigaa_client.private.documents import _CERTIFICATE_ACTION, Documents
from sigaa_client.private.print_reports import _MAX_HTML_CHARS, printable_html

MENU = """
<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf">
  <input type="hidden" name="menu:form_menu_discente" value="menu:form_menu_discente">
  <input type="hidden" name="jscook_action">
  <input type="hidden" name="javax.faces.ViewState" value="VS1">
</form>
"""

GRID = '<table id="horario"><tr><td>08:00 - 08:55</td><td><span id="2_1">---</span></td></tr></table>'
SCRIPT = "<script>var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT1234';</script>"

REPORT = f"""
<div id="relatorio-container" onload="alert(1)">
<div id="relatorio-cabecalho">
  <div id="ufrn"><img src="https://example.org/a" onerror="alert(2)"></div>
  <div id="texto">Universidade de Brasília - 15/12/2026</div>
  <div id="sinfo"><img src="https://example.org/b"></div>
  <a class="naoImprimir" href="javascript:print()">Imprimir</a>
</div>
<div id="relatorio">
<h3>Atestado de Matrícula</h3>
<div id="identificacao">Matrícula: 123456 | CPF: 99988877766</div>
<table id="matriculas">
  <tr>
    <td class="codigo">MAT1234</td>
    <td>Cálculo 1</td>
    <td class="turma">01</td>
    <td class="status">MATRICULADO(A)</td>
    <td class="horario">2M1 (10/08/2026 - 14/12/2026)</td>
  </tr>
</table>
{GRID}
{SCRIPT}
<div id="autenticacao"><p>Código de verificação: a123456789</p></div>
</div>
<div id="relatorio-rodape"><a href="javascript:alert(3)">SIGAA</a>
<style>body {{color: red}}</style><p style="background:url(https://example.org)">Texto</p>
<iframe src="https://example.org"></iframe>
<embed src="https://example.org/x"><button>X</button></div></div>"""

GRADES = """
<div id="relatorio-paisagem-container">
<div id="relatorio-cabecalho">
  <div id="ufrn"><img src="https://example.org/a"></div>
  <div id="texto">15/12/2026</div>
  <div id="sinfo"><img src="https://example.org/b"></div>
</div>
<div id="relatorio">
<h3>Relatório de Notas do(a) Aluno(a)</h3>
<div id="identificacao">Aluno(a): Ana Silva - 123456<img src="https://example.org/c"></div>
<table class="tabelaRelatorio">
  <caption>2026.2</caption>
  <thead><tr><th>Código</th><th>Disciplina</th><th>Resultado</th></tr></thead>
  <tbody><tr><td>MAT1234</td><td>Cálculo 1</td><td>MS</td></tr></tbody>
</table>
</div>
<div id="relatorio-rodape">SIGAA | UnB</div></div>"""


def test_preenche_grade_remove_conteudo_ativo_e_mantem_quirks_mode():
    html = printable_html(REPORT, "enrollment-certificate", "123456")
    assert html.startswith('<html lang="pt-BR">')
    doc = BeautifulSoup(html, "lxml")
    assert doc.select_one("#horario span").text == "MAT1234"
    assert "a123456789" in doc.get_text()
    assert not doc.select(
        "script, iframe, embed, button, .naoImprimir, [onload], [onerror]"
    )
    assert "example.org" not in html and "alert(" not in html
    assert doc.select_one("#relatorio-rodape a")["href"] == "#"
    assert doc.select_one("#relatorio-rodape a")["tabindex"] == "-1"
    assert len(doc.select('img[src^="data:image/gif;base64,"]')) == 2
    assert "default-src 'none'" in html
    assert "color-scheme: light" in html
    assert "print-color-adjust: exact" in html
    assert "margin: 10mm" in html


def test_preserva_doctype_apenas_quando_declarado_no_sigaa():
    html = printable_html(
        "<!DOCTYPE html>" + REPORT, "enrollment-certificate", "123456"
    )
    assert html.startswith("<!DOCTYPE html>")


def test_normaliza_titulo_e_aceita_codigos_com_letra_ponto_e_hifen():
    html = (
        REPORT.replace("Atestado de Matrícula", "  ATESTADO DE MATRICULA ")
        .replace("MAT1234", "FGA-0001A.2")
        .replace("a123456789", "Z9K8M7")
    )
    doc = BeautifulSoup(
        printable_html(html, "enrollment-certificate", "123456"), "lxml"
    )
    assert doc.select_one("#horario span").text == "FGA-0001A.2"


def test_mescla_choque_de_horario_e_aceita_comentario_e_chaves_no_script():
    extra_row = """
    <tr>
      <td class="codigo">CIC0004</td>
      <td>Algoritmos</td>
      <td class="turma">01</td>
      <td class="status">Matriculado</td>
      <td class="horario">2M1</td>
    </tr>"""
    script = """<script>
    /* preenchimento */
    var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1234<br/>'; }
    var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'CIC0004';
    var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT1234';
    </script>"""
    html = REPORT.replace("</table>", extra_row + "</table>", 1).replace(
        "<script>var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT1234';</script>",
        script,
    )
    doc = BeautifulSoup(
        printable_html(html, "enrollment-certificate", "123456"), "lxml"
    )
    assert doc.select_one("#horario span").decode_contents() == "MAT1234<br/>CIC0004"


def test_aceita_atribuicao_direta_append_e_ternario_na_grade():
    extra_rows = """
    <tr>
      <td class="codigo">CIC0004</td>
      <td>Algoritmos</td>
      <td class="turma">01</td>
      <td class="status">Matriculado</td>
      <td class="horario">2M1</td>
    </tr>
    <tr>
      <td class="codigo">ENE0067</td>
      <td>Sinais</td>
      <td class="turma">02</td>
      <td class="status">Matriculado</td>
      <td class="horario">2M2</td>
    </tr>"""
    script = """<script>
    document.getElementById('2_1').innerHTML = 'MAT1234';
    var elem = document.getElementById('2_1');
    if (elem) elem.innerHTML += ', CIC0004';
    let elem = document.getElementById('2_2');
    if (elem) elem.innerHTML = (elem.innerHTML == '---') ? 'ENE0067' : elem.innerHTML + '<br/>ENE0067';
    </script>"""
    html = (
        REPORT.replace("</table>", extra_rows + "</table>", 1)
        .replace(
            GRID,
            GRID.replace(
                "</tr></table>",
                '</tr><tr><td>08:55 - 09:50</td><td><span id="2_2">---</span></td></tr></table>',
            ),
        )
        .replace(SCRIPT, script)
    )
    doc = BeautifulSoup(
        printable_html(html, "enrollment-certificate", "123456"), "lxml"
    )
    assert doc.find(id="2_1").decode_contents() == "MAT1234<br/>CIC0004"
    assert doc.find(id="2_2").decode_contents() == "ENE0067"

    two_part = html.replace(
        "elem.innerHTML + '<br/>ENE0067'", "elem.innerHTML + ', ' + 'ENE0067'"
    ).replace("Cálculo 1", "Tópicos de Sessão Expirada")
    doc_two = BeautifulSoup(
        printable_html(two_part, "enrollment-certificate", "123456"), "lxml"
    )
    assert doc_two.find(id="2_2").decode_contents() == "ENE0067"


def test_confere_cada_dia_e_periodo_com_ids_nao_sequenciais():
    html = REPORT.replace("2M1 (", "24M12 2T6 2N4 (")
    with pytest.raises(SigaaParseError, match="ausente na grade"):
        printable_html(html, "enrollment-certificate", "123456")
    grid = (
        '<table id="horario">'
        "<tr><th>Horários</th></tr><tr><td></td></tr>"
        '<tr><td>08:00 - 08:55</td><td><span id="2_1">---</span></td><td id="4_1">MAT1234</td></tr>'
        '<tr><td>08:55 - 09:50</td><td id="2_2">MAT1234</td><td id="4_2">MAT1234</td></tr>'
        '<tr><td>18:00 - 18:55</td><td id="2_99">MAT1234</td></tr>'
        '<tr><td>21:40 - 22:30</td><td id="2_2150119">MAT1234</td></tr>'
        "</table>"
    )
    complete = html.replace(GRID, grid)
    assert "MAT1234" in printable_html(complete, "enrollment-certificate", "123456")
    with pytest.raises(SigaaParseError, match="Grade horária incompleta"):
        printable_html(
            complete.replace("2_2150119", "3_2150119"),
            "enrollment-certificate",
            "123456",
        )
    with pytest.raises(SigaaParseError, match="inconsistente"):
        printable_html(
            complete.replace("4_1", "4_77"), "enrollment-certificate", "123456"
        )
    with pytest.raises(SigaaParseError, match="duplicado"):
        printable_html(
            complete.replace("08:55 - 09:50", "08:00 - 08:55"),
            "enrollment-certificate",
            "123456",
        )


def test_descarta_script_alheio_ou_em_bloco_ignorado():
    html = REPORT.replace(
        "</script>",
        "</script><script>var titulo = 'Exemplo';</script>"
        "<div class=\"naoImprimir\"><script>document.getElementById('2_1').innerHTML = 'X';</script></div>"
        "<template><script>document.getElementById('2_1').innerHTML = 'Y';</script></template>",
    )
    result = printable_html(html, "enrollment-certificate", "123456")
    assert "Exemplo" not in result and "MAT1234" in result


@pytest.mark.parametrize(
    "field", ["autenticacao", "matriculas", "identificacao", "horario"]
)
def test_rejeita_campo_obrigatorio_removido_na_limpeza(field):
    html = REPORT.replace(f'id="{field}"', f'id="{field}" class="naoImprimir"')
    with pytest.raises(SigaaParseError):
        printable_html(html, "enrollment-certificate", "123456")


def test_permite_atestado_sem_grade_quando_disciplina_nao_tem_horario():
    html = (
        REPORT.replace("2M1 (10/08/2026 - 14/12/2026)", "A definir")
        .replace(GRID, "")
        .replace(SCRIPT, "")
    )
    assert "A definir" in printable_html(html, "enrollment-certificate", "123456")


def test_permite_linha_vazia_com_colspan_e_rejeita_disciplina_estranha_na_grade():
    empty_rows = REPORT.replace(
        REPORT[REPORT.index("<tr>") : REPORT.index("</table>") + 8],
        '<tr><td colspan="5">Nenhuma turma</td></tr></table>',
    ).replace(
        "<script>var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT1234';</script>",
        "",
    )
    assert "Nenhuma turma" in printable_html(
        empty_rows, "enrollment-certificate", "123456"
    )
    with pytest.raises(SigaaParseError, match="ausente nas matrículas"):
        printable_html(
            empty_rows.replace("---", "OUTRA99"), "enrollment-certificate", "123456"
        )


@pytest.mark.parametrize("value", ["123", "111111", "99988877766"])
def test_rejeita_matricula_divergente_ou_em_outro_campo(value):
    with pytest.raises(SigaaParseError, match="Matrícula"):
        printable_html(REPORT, "enrollment-certificate", value)


@pytest.mark.parametrize(
    "html",
    [
        '<input type="password">',
        '<form id="fm1"></form>',
        '<input name="user.login">',
        '<input name="j_username">',
        '<form action="/sigaa/verTelaLogin.do"></form>',
        '<ul class="erros"><li>Sessão expirada. Faça login novamente.</li></ul>',
        REPORT.replace("a123456789", ""),
        REPORT.replace("2M1 (", "2M6 ("),
        REPORT.replace("if (elem)", ""),
        REPORT.replace('id="2_1"', ""),
        REPORT.replace("15/12/2026", ""),
        REPORT.replace("SIGAA</a>", "</a>").replace("Texto", ""),
        REPORT.replace('<div id="sinfo"><img src="https://example.org/b"></div>', ""),
        REPORT + '<div id="relatorio-container"></div>',
        REPORT.replace(GRID, ""),
        REPORT.replace(SCRIPT, ""),
        REPORT.replace(
            "<td>Cálculo 1</td>",
            "<td></td>",
        ),
        REPORT.replace("'MAT1234'", "'---'"),
        REPORT.replace(
            "elem.innerHTML = 'MAT1234';",
            "elem.innerHTML = elem.innerHTML == '---' ? 'MAT1234' : elem.innerHTML + ', OUTRO';",
        ),
        REPORT.replace(
            "elem.innerHTML = 'MAT1234';",
            "elem.innerHTML += elem.innerHTML == '---' ? 'MAT1234' : elem.innerHTML + ', MAT1234';",
        ),
        REPORT + " " * _MAX_HTML_CHARS,
    ],
)
def test_recusa_atestado_invalido_ou_incompleto(html):
    with pytest.raises(SigaaParseError):
        printable_html(html, "enrollment-certificate", "123456")


def test_preserva_notas_em_quirks_mode_e_valida_estrutura():
    result = printable_html(GRADES, "grades", "123456")
    assert result.startswith('<html lang="pt-BR">')
    assert "A4 portrait" in result
    assert "data:image/jpeg;base64," in result
    with pytest.raises(SigaaParseError):
        printable_html(GRADES.replace("<td>MS</td>", ""), "grades", "123456")
    with pytest.raises(SigaaParseError):
        printable_html(
            GRADES.replace("<tbody>", '<tbody class="naoImprimir">'), "grades", "123456"
        )
    with pytest.raises(SigaaParseError):
        printable_html(GRADES, "grades", "999999")


@pytest.mark.parametrize(
    "panel,expected",
    [
        ('<ul class="erros"><li>Indisponível</li></ul>', "Indisponível"),
        ('<div class="mensagemErro">Sem vínculo ativo</div>', "Sem vínculo ativo"),
        (
            '<div id="painel-erros"><ul class="erros"><li>Repetida</li></ul></div>',
            "Repetida",
        ),
    ],
)
def test_exibe_recusa_do_sigaa_sem_duplicar(panel, expected):
    with pytest.raises(DocumentUnavailable) as error:
        printable_html(panel, "grades", "123456")
    assert str(error.value) == expected


async def test_get_printable_report_respeita_charset_e_renova_sessao():
    session = AsyncMock()
    session.get.return_value = httpx.Response(200, text=MENU)
    encoded = REPORT.encode("utf-8")
    session.post.side_effect = [
        SessionRenewed(),
        httpx.Response(
            200,
            content=encoded,
            headers={"Content-Type": "text/html; charset=utf-8"},
        ),
    ]
    result = await Documents(session).get_printable_report(
        "enrollment-certificate", "123456"
    )
    assert "Atestado de Matrícula" in result
    assert session.post.call_args_list[-1].kwargs["data"]["jscook_action"] == (
        _CERTIFICATE_ACTION
    )
    session.get.return_value = httpx.Response(200, text=MENU)
    session.post.side_effect = None
    session.post.return_value = httpx.Response(
        200,
        content=REPORT.encode("iso-8859-1"),
        headers={"Content-Type": "text/html"},
    )
    fallback = await Documents(session).get_printable_report(
        "enrollment-certificate", "123456"
    )
    assert "Cálculo 1" in fallback
