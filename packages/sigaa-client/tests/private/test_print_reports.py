import pytest
from bs4 import BeautifulSoup

from sigaa_client import DocumentUnavailable, SigaaParseError
from sigaa_client.private.print_reports import printable_html

REPORT = """
<div id="relatorio-container" onload="alert(1)">
<div id="relatorio-cabecalho"><div id="ufrn"><img src="https://example.org/a" onerror="alert(2)"></div></div>
<div id="relatorio">
<h3>Atestado de Matrícula</h3>
<div id="identificacao">Matrícula: 123456</div>
<div id="matriculas">MAT1234 24M12</div>
<table id="horario"><tr><td><span id="2_1">---</span></td></tr></table>
<script>var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT1234';</script>
<div id="autenticacao"><p>Código de verificação: a123456789</p></div>
</div>
<div id="relatorio-rodape"><a href="javascript:alert(3)">SIGAA</a>
<style>body {color: red}</style><p style="background:url(https://example.org)">Texto</p>
<iframe src="https://example.org"></iframe></div></div>"""


def test_preenche_grade_e_remove_conteudo_ativo():
    html = printable_html(REPORT, "enrollment-certificate", "123456")
    doc = BeautifulSoup(html, "lxml")
    assert doc.select_one("#horario span").text == "MAT1234"
    assert "a123456789" in doc.get_text()
    assert not doc.select("script, iframe, a, [onload], [onerror]")
    assert "example.org" not in html and "alert(" not in html
    assert doc.img["src"].startswith("data:image/gif;base64,")
    assert "default-src 'none'" in html


@pytest.mark.parametrize("value", ["123", "111111"])
def test_rejeita_matricula_divergente(value):
    with pytest.raises(SigaaParseError):
        printable_html(REPORT, "enrollment-certificate", value)


@pytest.mark.parametrize("field", ["a123456789", "if (elem)", 'id="2_1"'])
def test_recusa_atestado_incompleto(field):
    with pytest.raises(SigaaParseError):
        printable_html(REPORT.replace(field, ""), "enrollment-certificate", "123456")


def test_preserva_modo_de_compatibilidade_das_notas():
    html = (
        REPORT.replace("relatorio-container", "relatorio-paisagem-container")
        .replace("Atestado de Matrícula", "Relatório de Notas do(a) Aluno(a)")
        .replace('id="horario"', 'class="tabelaRelatorio"')
    )
    result = printable_html(html, "grades", "123456")
    assert result.startswith("<html")
    assert "A4 portrait" in result
    assert "<script" not in result


def test_exibe_recusa_do_sigaa():
    with pytest.raises(DocumentUnavailable, match="Indisponível"):
        printable_html(
            '<ul class="erros"><li>Indisponível</li></ul>', "grades", "123456"
        )
