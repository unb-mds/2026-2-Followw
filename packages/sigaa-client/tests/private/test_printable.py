import pytest
from bs4 import BeautifulSoup

from sigaa_client import SigaaParseError
from sigaa_client.private.printable import printable_html

REGISTRATION = "251000000"


def _page(body: str, container: str = "relatorio-container") -> str:
    return (
        f'<html><body><div id="{container}" onload="alert(1)">'
        f"<h3>Relatório &lt;A&gt;</h3><p>Matrícula: {REGISTRATION}</p>{body}</div>"
        "<p>fora do relatório</p></body></html>"
    )


def _print(html: str, registration: str = REGISTRATION) -> str:
    return printable_html(BeautifulSoup(html, "lxml"), registration)


def _grid(script: str) -> str:
    return _page(
        "<p>MAT0025 e FGA-0001.A</p>"
        '<table id="horario"><tr><td><span id="2_1">---</span></td>'
        f'<td id="2_2">---</td></tr></table><script>{script}</script>'
    )


@pytest.mark.parametrize(
    "container", ["relatorio-container", "relatorio-paisagem-container"]
)
def test_gera_documento_autocontido_com_o_titulo_do_relatorio(container: str) -> None:
    html = _print(_page("", container))

    assert "<title>Relatório &lt;A&gt;</title>" in html
    assert "default-src 'none'" in html
    assert f'<div id="{container}">' in html
    assert "fora do relatório" not in html
    # O SIGAA não declara doctype, e as fontes das tabelas dependem disso.
    assert html.startswith("<html")


def test_remove_conteudo_ativo_e_botoes_da_tela() -> None:
    html = _print(
        _page(
            """
            <!-- comentário --><form action="/x"><b onclick="alert(2)">texto</b>
            <input type="hidden" value="segredo"></form>
            <a href="javascript:alert(3)">link</a><iframe src="//externo.invalid"></iframe>
            <img src="//externo.invalid/a.gif" onerror="alert(4)"><custom>solto</custom>
            <span class="voltar">Voltar</span><span class="naoImprimir">Imprimir</span>
            """
        )
    )

    report = BeautifulSoup(html, "lxml").body
    assert report is not None
    assert "<b>texto</b>" in str(report)
    assert "link" in report.get_text() and "solto" in report.get_text()
    for removed in (
        *("alert(", "externo.invalid", "segredo", "comentário", "Voltar", "Imprimir"),
        *("<a", "<form", "<img", "<custom"),
    ):
        assert removed not in str(report)


def test_preserva_os_estilos_do_relatorio_e_embute_as_imagens_conhecidas() -> None:
    html = _print(
        _page(
            "<style>.nota { width: 48px; }</style>"
            '<p style="color: #922">INDEFERIDA</p>'
            '<img src="/shared/img/instituicao/ufrn.gif" height="40">'
        )
    )

    doc = BeautifulSoup(html, "lxml")
    assert ".nota { width: 48px; }" in html
    assert '<p style="color: #922">' in html
    assert [str(img["src"])[:22] for img in doc.select("img")] == [
        "data:image/gif;base64,"
    ]


def test_estilo_do_atestado_so_entra_nos_atestados() -> None:
    assert "#matriculas span" not in _print(_page(""))
    assert "#matriculas span" in _print(_page('<table id="matriculas"></table>'))


@pytest.mark.parametrize(
    "script",
    [
        "var elem = document.getElementById('2_1'); if (elem) elem.innerHTML = 'MAT0025';",
        'document.getElementById("2_1").innerHTML += ", MAT0025"; // fim',
        (
            "let elem = document.getElementById('2_1'); if (elem) { elem.innerHTML = "
            "(elem.innerHTML == '---') ? 'MAT0025' : elem.innerHTML + '<br/>MAT0025'; }"
        ),
    ],
)
def test_preenche_a_grade_sem_executar_o_script(script: str) -> None:
    doc = BeautifulSoup(_print(_grid(script)), "lxml")

    assert doc.find(id="2_1").decode_contents() == "MAT0025"
    assert doc.find(id="2_2").decode_contents() == "---"
    assert not doc.select("script")


def test_choque_de_horario_mostra_as_duas_disciplinas() -> None:
    script = (
        "document.getElementById('2_1').innerHTML = 'MAT0025';"
        "document.getElementById('2_1').innerHTML = 'FGA-0001.A';"
        "document.getElementById('1_9').innerHTML = 'MAT0025';"
    )

    doc = BeautifulSoup(_print(_grid(script)), "lxml")

    assert doc.find(id="2_1").decode_contents() == "MAT0025<br/>FGA-0001.A"


@pytest.mark.parametrize("value", ["codigo", "'XYZ9999'"])
def test_grade_em_formato_desconhecido_levanta_erro_de_parse(value: str) -> None:
    script = f"document.getElementById('2_1').innerHTML = {value};"

    with pytest.raises(SigaaParseError, match="Horário 2_1"):
        _print(_grid(script))


def test_recusa_tela_sem_relatorio_ou_de_outra_matricula() -> None:
    with pytest.raises(SigaaParseError, match="Relatório ausente"):
        _print("<html><body><h2>Portal do Discente</h2></body></html>")
    with pytest.raises(SigaaParseError, match="sem a matrícula"):
        _print(_page(""), "25100000")


def test_remove_tags_rawtext_legadas_e_recursos_externos_no_css() -> None:
    html = _print(
        _page(
            '<style>@import url("https://evil.invalid/a.css");'
            " .nota { background: url(https://evil.invalid/x.png); width: 48px; }</style>"
            '<p style="background: url(https://evil.invalid/y.png); color: #922">ok</p>'
            '<p style="background: url(https://evil.invalid/z.png)">sem estilo</p>'
            "<title>falso</title><xmp>xmp</xmp><noembed>noembed</noembed>"
            "<noframes>noframes</noframes><plaintext>resto bruto"
        )
    )

    assert "evil.invalid" not in html
    assert "@import" not in html
    assert "url(" not in html
    assert "width: 48px;" in html
    assert 'style="; color: #922"' in html or "color: #922" in html
    for removed in ("falso", "xmp", "noembed", "noframes", "resto bruto"):
        assert removed not in html
