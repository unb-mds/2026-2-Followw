from datetime import date

import pytest
from bs4 import BeautifulSoup

from sigaa_client import MaterialKind, SigaaParseError
from sigaa_client.private.materials import _find_file
from sigaa_client.private.posts import _parse_topics

TOPICO = """
<form id="formAva"><div class="topico-aula">
  <div class="titulo">Unidade 1 (10/08/2026)</div>
  <div class="conteudotopico"><p>Introdução</p><div class="item">{}</div></div>
</div></form>
"""
IMAGENS = """
<span><img src="/sigaa/img/indicator.gif"></span>
<span>
  <img src="/a.png"><img src="/b.png">
  <a href="/sigaa/ava/"><img src="/c.png"></a>
  <p><strong>Guia de leitura</strong></p>
</span>
<div class="descricao-item">Leitura complementar</div>
"""
VIDEO = """
<h1>Vídeo da aula</h1>
<div class="descricao-item">
  <a href="https://example.org/apoio">Texto de apoio</a>
  <iframe src="https://www.youtube.com/embed/exemplo"></iframe>
  <a href="#" class="registrarVideo_42" id="formAva:0:registrar"
     onclick="jsfcljs(f,{'id':'42'},'')" style="display:none"></a>
</div>
"""
APOIO = """
<div class="descricao-item">
  Inicia em 10/08/2026 às 08h 00 e finaliza em 14/08/2026 às 23h 59
  <h1>Como resolver</h1>
  <iframe src="https://www.youtube.com/embed/exemplo"></iframe>
</div>
"""


def test_imagens_e_legenda_ficam_no_topico_sem_link_generico_do_ava():
    [topic] = _parse_topics(BeautifulSoup(TOPICO.format(IMAGENS), "lxml"))
    assert topic.content.startswith("Introdução")
    assert "**Guia de leitura**" in topic.content
    assert topic.content.endswith("Leitura complementar")
    assert topic.content.count("![") == 3
    for name in "abc":
        assert f"![](https://sigaa.unb.br/{name}.png)" in topic.content
    assert "/sigaa/ava/" not in topic.content


def test_imagem_com_destino_externo_mantem_link_e_legenda():
    html = '<a href="https://example.org/guia"><img src="capa.png"></a><p>Guia</p>'
    _, guide = _parse_topics(BeautifulSoup(TOPICO.format(html), "lxml"))
    assert guide.title == "Guia"
    assert guide.url == "https://example.org/guia"
    assert guide.material_kind == MaterialKind.LINK


def test_video_prioriza_iframe_e_preserva_link_na_descricao():
    topic, video = _parse_topics(BeautifulSoup(TOPICO.format(VIDEO), "lxml"))
    assert video.topic_id == topic.id
    assert video.title == "Vídeo da aula"
    assert video.url == "https://www.youtube.com/embed/exemplo"
    assert video.content == "[Texto de apoio](https://example.org/apoio)"
    assert video.sigaa_id is None
    assert video.material_kind == MaterialKind.LINK


def test_imagem_na_descricao_nao_remove_video_do_topico():
    html = VIDEO.replace(
        '<a href="https://example.org/apoio">Texto de apoio</a>',
        '<a href="/sigaa/ava/"><img src="/capa.png"></a>',
    )
    topic, video = _parse_topics(BeautifulSoup(TOPICO.format(html), "lxml"))
    assert video.topic_id == topic.id
    assert video.url == "https://www.youtube.com/embed/exemplo"
    assert "https://sigaa.unb.br/capa.png" in video.content
    assert "capa.png" not in topic.content


def test_video_na_descricao_preserva_download_do_arquivo():
    link = """<a href="#" onclick="jsfcljs(f,{'id':'101'},'')">Lista.pdf</a>"""
    _, original = _parse_topics(BeautifulSoup(TOPICO.format(link), "lxml"))
    soup = BeautifulSoup(TOPICO.format(link + APOIO), "lxml")
    _, file = _parse_topics(soup)
    assert file.id == original.id
    assert file.material_kind == MaterialKind.FILE
    assert _find_file(soup.form, original.id).params["id"] == "101"


def test_video_na_descricao_preserva_tarefa_e_prazo():
    link = """<a href="#" id="formAva:tarefa" onclick="jsfcljs(f,{'id':'102'},'')">Lista</a>"""
    _, task = _parse_topics(BeautifulSoup(TOPICO.format(link + APOIO), "lxml"))
    assert task.material_kind == MaterialKind.ACTION
    assert task.sigaa_id == "102"
    assert task.title == "Lista"
    assert task.ends_on == date(2026, 8, 14)


def test_video_invalido_nao_vira_link_da_descricao():
    invalid = VIDEO.replace(
        "https://www.youtube.com/embed/exemplo", "javascript:void(0)"
    )
    with pytest.raises(SigaaParseError):
        _parse_topics(BeautifulSoup(TOPICO.format(invalid), "lxml"))


def test_link_de_video_sem_iframe_preserva_endereco_original():
    html = """
    <a href="https://youtu.be/exemplo">Vídeo</a>
    <a class="registrarVideo_42" href="#" style="display:none"></a>
    """
    _, video = _parse_topics(BeautifulSoup(TOPICO.format(html), "lxml"))
    assert video.url == "https://youtu.be/exemplo"
    assert video.title == "Vídeo"
