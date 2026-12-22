"""HTML inventado, no formato da tela de vínculos do SIGAA."""

import pytest

from sigaa_client import SigaaParseError
from sigaa_client.private.links import parse_links


def linha(numero: int, *celulas: str, classe: str = "") -> str:
    href = f"/sigaa/escolhaVinculo.do?dispatch=escolher&vinculo={numero}"
    colunas = "".join(f'<td><a href="{href}">{texto}</a></td>' for texto in celulas)
    return f'<tr class="{classe}">{colunas}</tr>'


def tela(*linhas: str) -> str:
    return f'<table class="tabela-selecao-vinculo">{"".join(linhas)}</table>'


def test_le_os_vinculos_com_matricula_e_situacao():
    links = parse_links(
        tela(
            linha(1, "Discente", "241000001", "Curso: ENGENHARIA DE SOFTWARE"),
            linha(2, "Discente", "251000002", "Curso: DIREITO", classe="inativo"),
        )
    )

    assert [(item.id, item.kind, item.active) for item in links] == [
        ("241000001", "Discente", True),
        ("251000002", "Discente", False),
    ]
    assert links[0].description == "ENGENHARIA DE SOFTWARE"


def test_vinculo_sem_matricula_usa_o_numero_da_linha():
    (link,) = parse_links(tela(linha(3, "Docente", "Departamento de Matemática")))

    assert link.id == "3"
    assert link.registration is None


def test_tela_sem_vinculo_reconhecido_e_erro_de_leitura():
    with pytest.raises(SigaaParseError):
        parse_links(tela())
