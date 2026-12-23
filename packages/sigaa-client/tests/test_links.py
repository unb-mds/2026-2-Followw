"""HTML inventado, no formato da tela de vínculos do SIGAA."""

import httpx
import pytest

from sigaa_client import Credentials, LinkChoiceRequired, SigaaClient, SigaaParseError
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


async def test_pede_nova_escolha_quando_o_vinculo_solicitado_some():
    page = httpx.Response(
        200,
        request=httpx.Request("GET", "https://sigaa.unb.br/sigaa/vinculos.jsf"),
        text=tela(linha(1, "Discente", "241000001")),
    )
    credentials = Credentials(
        registration="241000001", password="sintetica", link="251000002"
    )
    async with SigaaClient(credentials=credentials) as client:
        with pytest.raises(LinkChoiceRequired) as error:
            await client._session._choose_link(page)
    assert [link.id for link in error.value.links] == ["241000001"]
