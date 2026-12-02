import httpx
import pytest

from sigaa_client import PublicCourse, SigaaParseError, SigaaPublicClient
from sigaa_client.config import PUBLIC_HOME_PATH

LIST_PATH = "/sigaa/public/curso/lista.jsf"


def _row(sigaa_id, name, degree, shift, modality="Presencial", extra=""):
    return f"""
<tr class="linhaPar"><td>{name}</td>{extra}<td>{degree}</td><td>{shift}</td><td>BRASÍLIA</td>
<td>{modality}</td><td>{degree}</td><td>COORD</td>
<td><a href="portal.jsf?id={sigaa_id}&lc=pt_BR&nivel=G" title="Visualizar Página do Curso"></a></td></tr>"""


def _page(*rows):
    return f"""
<form id="formListagemCursos"><table class="listagem">
<thead><tr><th>Nome</th><th>Grau Acadêmico</th><th>Turno</th><th>Sede</th>
<th>Modalidade</th><th>Grau acadêmico</th><th>Coordenação</th><th></th></tr></thead>
<tbody>{"".join(rows)}</tbody></table></form>"""


UNIT_ICB = '<tr><td colspan="7" class="subFormulario"> ICB - INSTITUTO DE CIÊNCIAS BIOLÓGICAS </td></tr>'
UNIT_ADM = (
    '<tr><td colspan="7" class="subFormulario">ADM - DEPTO ADMINISTRAÇÃO</td></tr>'
)


async def _list(page):
    def fake(request):
        if request.url.path == PUBLIC_HOME_PATH:
            return httpx.Response(200, text="home")
        assert request.url.path == LIST_PATH
        assert request.url.params["nivel"] == "G"
        return httpx.Response(200, text=page)

    async with SigaaPublicClient(transport=httpx.MockTransport(fake)) as client:
        return await client.courses.list_courses()


async def test_cursos_homonimos_se_distinguem_pelo_grau_e_pela_modalidade():
    page = _page(
        UNIT_ICB,
        _row(414393, "CIÊNCIAS BIOLÓGICAS", "Licenciatura", "DIURNO", "A Distância"),
        _row(414391, "CIÊNCIAS BIOLÓGICAS", "Bacharelado", "DIURNO"),
    )

    assert await _list(page) == [
        PublicCourse(
            sigaa_id=414393,
            name="CIÊNCIAS BIOLÓGICAS",
            degree="Licenciatura",
            shift="DIURNO",
            modality="A Distância",
            unit_code="ICB",
        ),
        PublicCourse(
            sigaa_id=414391,
            name="CIÊNCIAS BIOLÓGICAS",
            degree="Bacharelado",
            shift="DIURNO",
            modality="Presencial",
            unit_code="ICB",
        ),
    ]


async def test_unidade_vem_do_cabecalho_do_grupo_e_vale_ate_o_proximo():
    page = _page(
        UNIT_ADM,
        _row(1, "ADMINISTRAÇÃO", "Bacharelado", "NOTURNO"),
        UNIT_ICB,
        _row(2, "BIOLOGIA", "Bacharelado", "DIURNO"),
    )

    assert [c.unit_code for c in await _list(page)] == ["ADM", "ICB"]


async def test_grau_ausente_fica_nulo_sem_perder_o_curso():
    page = _page(UNIT_ADM, _row(1, "ADMINISTRAÇÃO", "", "DIURNO"))

    (course,) = await _list(page)
    assert (course.degree, course.shift) == (None, "DIURNO")


async def test_curso_antes_de_qualquer_unidade_e_barulhento():
    page = _page(_row(1, "ADMINISTRAÇÃO", "Bacharelado", "DIURNO"))

    with pytest.raises(SigaaParseError, match="sem unidade"):
        await _list(page)


async def test_lista_sem_cursos_e_barulhenta():
    with pytest.raises(SigaaParseError, match="Nenhum curso"):
        await _list(_page(UNIT_ADM))


async def test_pagina_sem_a_tabela_e_barulhenta():
    with pytest.raises(SigaaParseError, match="Tabela de cursos"):
        await _list("<p>fora do ar</p>")
