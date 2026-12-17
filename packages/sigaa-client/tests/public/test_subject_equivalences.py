import pytest
from bs4 import BeautifulSoup

from sigaa_client import SigaaParseError, SpecificEquivalence
from sigaa_client.public.subject_details import parse_subject_details

BASE_TABLE = """
<table class="visualizacao">
  <tr><th>Unidade Responsável:</th><td>FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA - 11.01.01</td></tr>
  <tr><th>Código:</th><td>FGA0158</td></tr>
  <tr><th>Nome:</th><td>ORIENTAÇÃO A OBJETOS</td></tr>
  <tr><th>Pré-Requisitos:</th><td>-</td></tr>
  <tr><th>Co-Requisitos:</th><td>-</td></tr>
  <tr><th>Equivalências:</th><td>-</td></tr>
</table>
"""


def _page(specific_table: str = "") -> BeautifulSoup:
    return BeautifulSoup(BASE_TABLE + specific_table, "lxml")


def test_sem_tabela_de_equivalencias_especificas_retorna_vazio():
    details = parse_subject_details(_page(), "FGA0158")
    assert details.specific_equivalences == ()


def test_extrai_equivalencias_especificas_com_curriculo_e_vigencia():
    table = """
    <table class="subFormulario">
      <caption>Equivalência(s) Específica(s)</caption>
      <thead>
        <tr>
          <th>Equivalências Específicas</th>
          <th>Matriz Curricular</th>
          <th>Currículo</th>
          <th>Início da Vigência</th>
          <th>Fim da Vigência</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><acronym title="CIC0151">CIC0151</acronym></td>
          <td>ENGENHARIA DE COMPUTAÇÃO - Bacharelado - Presencial - D</td>
          <td>1741/1 - 2016.1</td>
          <td>2016.1</td>
          <td></td>
        </tr>
        <tr>
          <td>( ( <acronym title="CIC0151">CIC0151</acronym> ) OU ( CIC0197 ) )</td>
          <td>ENGENHARIA DE SOFTWARE - Bacharelado - Presencial - D</td>
          <td>6360/1 - 2017.1</td>
          <td>2008.2</td>
          <td>2024.2</td>
        </tr>
        <tr>
          <td>CIC0151</td>
          <td>ENGENHARIA - Bacharelado - Presencial - D</td>
          <td>6009/1</td>
          <td>-</td>
          <td>-</td>
        </tr>
      </tbody>
    </table>
    """
    details = parse_subject_details(_page(table), "FGA0158")
    assert details.specific_equivalences == (
        SpecificEquivalence(
            equivalences="CIC0151",
            matrix="ENGENHARIA DE COMPUTAÇÃO - Bacharelado - Presencial - D",
            curriculum_code="1741/1",
            curriculum_valid_from="2016.1",
            start_semester="2016.1",
            end_semester=None,
        ),
        SpecificEquivalence(
            equivalences="( ( CIC0151 ) OU ( CIC0197 ) )",
            matrix="ENGENHARIA DE SOFTWARE - Bacharelado - Presencial - D",
            curriculum_code="6360/1",
            curriculum_valid_from="2017.1",
            start_semester="2008.2",
            end_semester="2024.2",
        ),
        SpecificEquivalence(
            equivalences="CIC0151",
            matrix="ENGENHARIA - Bacharelado - Presencial - D",
            curriculum_code="6009/1",
            curriculum_valid_from=None,
            start_semester=None,
            end_semester=None,
        ),
    )


def test_ignora_linha_com_expressao_vazia_ou_traco():
    table = """
    <table class="subFormulario">
      <caption>Equivalência(s) Específica(s)</caption>
      <tr>
        <th>Equivalências Específicas</th>
        <th>Matriz Curricular</th>
        <th>Currículo</th>
        <th>Início da Vigência</th>
        <th>Fim da Vigência</th>
      </tr>
      <tr><td>-</td><td>MATRIZ</td><td>6360/1 - 2017.1</td><td>2017.1</td><td></td></tr>
    </table>
    """
    assert parse_subject_details(_page(table), "FGA0158").specific_equivalences == ()


@pytest.mark.parametrize(
    "table,error",
    [
        (
            "<table><caption>Equivalência(s) Específica(s)</caption><tr><td>a</td></tr></table>",
            "Cabeçalho de equivalências específicas ausente",
        ),
        (
            "<table><caption>Equivalência(s) Específica(s)</caption><tr><th>Outro</th></tr></table>",
            "Colunas inesperadas",
        ),
        (
            """<table><caption>Equivalência(s) Específica(s)</caption>
            <tr><th>Equivalências Específicas</th><th>Matriz Curricular</th>
            <th>Currículo</th><th>Início da Vigência</th><th>Fim da Vigência</th></tr>
            <tr><td>CIC0151</td><td>MATRIZ</td></tr></table>""",
            "Linha malformada",
        ),
        (
            """<table><caption>Equivalência(s) Específica(s)</caption>
            <tr><th>Equivalências Específicas</th><th>Matriz Curricular</th>
            <th>Currículo</th><th>Início da Vigência</th><th>Fim da Vigência</th></tr>
            <tr><td>CIC0151</td><td></td><td>6360/1 - 2017.1</td><td>2017.1</td><td></td></tr></table>""",
            "Currículo ou matriz ausente",
        ),
    ],
)
def test_tabela_de_equivalencias_especificas_malformada_e_barulhenta(table, error):
    with pytest.raises(SigaaParseError, match=error):
        parse_subject_details(_page(table), "FGA0158")
