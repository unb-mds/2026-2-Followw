from io import BytesIO
from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup
from PIL import Image

from sigaa_client import DocumentUnavailable, SigaaParseError
from sigaa_client.private.reports import prepare_enrollment, prepare_grades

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
<table id="horario"><tr><td id="2_1">---</td></tr></table>
<script>var elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = 'MAT1'; }</script>
<div id="autenticacao">Código de verificação: abc1234567</div>
""")


@pytest.fixture
def session():
    image = BytesIO()
    Image.new("RGB", (2, 2)).save(image, "GIF")

    async def asset(path, **kwargs):
        assert not kwargs["follow_redirects"]
        if path.endswith(".css"):
            return httpx.Response(
                200,
                text="""p {color: red; background: url(https://externo.invalid);
                    /*width: expression(document.body.clientWidth);*/
                }""",
                headers={"Content-Type": "text/css"},
            )
        return httpx.Response(200, content=image.getvalue())

    return AsyncMock(get=AsyncMock(side_effect=asset))


@pytest.mark.parametrize("doctype", ["", "<!DOCTYPE html>"])
async def test_notas_preservam_modo_e_tabela_sem_recursos_externos(session, doctype):
    html = await prepare_grades(session, doctype + GRADES, "111")
    assert html.startswith("<!DOCTYPE") == bool(doctype)
    assert "10mm" in html and "Cálculo" in html and "MS" in html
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
    session.get.assert_not_called()


async def test_atestado_preenche_grade_sem_executar_script(session):
    html = await prepare_enrollment(session, ENROLLMENT, "111")
    assert "12mm" in html and "abc1234567" in html
    assert "<script" not in html
    assert BeautifulSoup(html, "lxml").find(id="2_1").text == "MAT1"


@pytest.mark.parametrize(
    "html",
    [
        ENROLLMENT.replace("111", "222"),
        ENROLLMENT.replace("abc1234567", ""),
        ENROLLMENT.replace("matriculadas: 1", "matriculadas: 2"),
        ENROLLMENT.replace("'MAT1'", "'OUTRA'"),
        ENROLLMENT.replace("elem.innerHTML", "elem.innerText"),
        ENROLLMENT.replace("relatorio-rodape", "outro"),
        ENROLLMENT.replace("/shared/css/ufrn_relatorio.css", "https://[invalido"),
        ENROLLMENT.replace(
            "/shared/img/instituicao/ufrn.gif", "https://externo.invalid/logo"
        ),
        '<input type="password">',
    ],
)
async def test_atestado_invalido_nao_emite(session, html):
    with pytest.raises(SigaaParseError):
        await prepare_enrollment(session, html, "111")
    session.get.assert_not_called()


async def test_notas_sem_resultado_ou_com_erro_nao_emitem(session):
    with pytest.raises(SigaaParseError):
        await prepare_grades(session, GRADES.replace("<td>MS</td>", ""), "111")
    with pytest.raises(DocumentUnavailable):
        await prepare_grades(
            session, '<ul class="erros"><li>Indisponível</li></ul>', "111"
        )
