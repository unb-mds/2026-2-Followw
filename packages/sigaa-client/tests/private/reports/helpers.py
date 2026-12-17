from io import BytesIO

from PIL import Image

JAWR_LOADER = (
    "JAWR.loader.cssbundles=["
    'r("/bundles/css/sigaa_base.css","/gzip_1664710823/",["/css/ufrn.css"])'
    "];JAWR.loader.cssmapping='/shared/cssBundles';"
)

PAGE = """
<html><head><link rel="stylesheet" href="/shared/css/ufrn_relatorio.css"></head>
<body onload="danger()">
<div id="relatorio-cabecalho">
<a href="https://externo.invalid">01/11/2026</a>
<div id="ufrn"><img src="/shared/img/instituicao/ufrn.gif"></div>
<div id="sinfo"><img src="/shared/img/instituicao/sinfo.gif"></div></div>
<div id="relatorio"><input type="hidden" value="segredo">{}</div>
<div id="relatorio-rodape">SIGAA</div></body></html>
"""

GRADES = PAGE.format("""
<h3>Relatório de Notas do(a) Aluno(a)</h3>
<div id="identificacao">Aluno(a): Ana - 111</div>
<table class="tabelaRelatorio"><caption>2026.2</caption>
<thead><tr><th>Código</th><th>Disciplina</th><th>Resultado</th></tr></thead>
<tbody><tr><td>MAT1</td><td>Cálculo</td><td>MS</td></tr></tbody></table>
""")

ENROLLMENT = PAGE.format("""
<h3>Atestado de Matrícula</h3>
<div id="identificacao">Matrícula: 111</div>
<table id="matriculas"><tr><td class="codigo">MAT1</td><td>Cálculo</td>
<td class="turma">A</td><td class="status">Matriculado</td>
<td class="horario">2M1</td></tr></table>
Turmas matriculadas: 1
<table id="horario"><tr><td>08:00 - 08:55</td><td id="2_1">---</td></tr></table>
<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>
<div id="autenticacao">Código de verificação: abc1234567</div>
""")


def gif_bytes() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (2, 2)).save(buffer, "GIF")
    return buffer.getvalue()
