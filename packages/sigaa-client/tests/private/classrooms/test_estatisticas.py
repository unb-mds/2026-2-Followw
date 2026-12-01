from io import BytesIO
from pathlib import Path

import pytest
from bs4 import BeautifulSoup
from PIL import Image

from sigaa_client import StudentSituation
from sigaa_client.exceptions import SigaaParseError
from sigaa_client.private.classrooms import (
    _chart_source,
    _open_statistics,
    _parse_statistics,
)
from sigaa_client.private.statistics_chart import legend_percentages

from ...fakes import FakeSession

CLASSROOM_HOME = """
<html><body>
<form id="formMenu" name="formMenu" action="/sigaa/ava/index.jsf">
  <a href="#" onclick="jsfcljs(document.getElementById('formMenu'),
    {'formMenu:j_id_jsp_142':'formMenu:j_id_jsp_142'},'');">Situação dos Discentes</a>
  <input name="javax.faces.ViewState" type="hidden" value="j_id6"/>
</form>
</body></html>
"""

STATISTICS_SCREEN = """
<html><body><div id="conteudo"><fieldset><legend>Estatísticas da Turma</legend>
<center><img alt="" src="/sigaa/cewolf;jsessionid=ABC?img=751359235"/></center>
</fieldset></div></body></html>
"""

GRAFICO = Path(__file__).resolve().parents[2] / "fixtures" / "classroom-statistics.png"
LEGENDA_TOP = 315  # a legenda ocupa as linhas abaixo do gráfico


def _sem_regiao(png: bytes, box: tuple[int, int, int, int]) -> bytes:
    image = Image.open(BytesIO(png)).convert("RGB")
    image.paste((255, 255, 255), box)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_estatisticas_casam_a_legenda_com_as_situacoes():
    estatisticas = _parse_statistics(GRAFICO.read_bytes())

    assert [(fatia.situation, fatia.percentage) for fatia in estatisticas] == [
        (StudentSituation.APROVADO, 64.9),
        (StudentSituation.REPROVADO, 31.6),
        (StudentSituation.REPROVADO_POR_FALTAS, 0.0),
        (StudentSituation.REPROVADO_POR_MEDIA_E_POR_FALTAS, 0.0),
        (StudentSituation.APROVADO_POR_NOTA, 0.0),
        (StudentSituation.REPROVADO_POR_NOTA, 0.0),
        (StudentSituation.REPROVADO_POR_NOTA_E_FALTAS, 0.0),
        (StudentSituation.TRANCADO, 3.5),
        (StudentSituation.MATRICULADO, 0.0),
    ]


def test_legenda_com_outro_numero_de_situacoes_e_barulhenta():
    png = _sem_regiao(GRAFICO.read_bytes(), (0, 372, 650, 400))  # apaga a última linha

    with pytest.raises(SigaaParseError):
        _parse_statistics(png)


def test_tela_de_estatisticas_sem_grafico_e_barulhenta():
    soup = BeautifulSoup('<html><div id="conteudo"></div></html>', "lxml")

    with pytest.raises(SigaaParseError):
        _chart_source(soup)


async def test_estatisticas_abre_pelo_postback_do_menu():
    session = FakeSession(CLASSROOM_HOME, STATISTICS_SCREEN)

    pagina = await _open_statistics(session, True)  # type: ignore[arg-type]

    assert _chart_source(BeautifulSoup(pagina, "lxml")).endswith("img=751359235")
    assert session.payload["formMenu:j_id_jsp_142"] == "formMenu:j_id_jsp_142"


def test_le_as_porcentagens_na_ordem_da_legenda():
    assert legend_percentages(GRAFICO.read_bytes()) == (
        64.9,
        31.6,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        3.5,
        0.0,
    )


def test_item_sem_porcentagem_e_barulhento():
    png = _sem_regiao(GRAFICO.read_bytes(), (20, LEGENDA_TOP, 158, 335))

    with pytest.raises(SigaaParseError):
        legend_percentages(png)


def test_imagem_sem_legenda_e_barulhenta():
    buffer = BytesIO()
    Image.new("RGB", (650, 400), (192, 192, 192)).save(buffer, format="PNG")

    with pytest.raises(SigaaParseError):
        legend_percentages(buffer.getvalue())
