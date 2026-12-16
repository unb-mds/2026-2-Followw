from unittest.mock import AsyncMock

import httpx
import pytest
from bs4 import BeautifulSoup

from sigaa_client import SigaaParseError
from sigaa_client.config import REPORT_JAWR_LOADER_PATH
from sigaa_client.private import report_html
from sigaa_client.private.reports import prepare_enrollment, prepare_grades

from .helpers import ENROLLMENT, GRADES, gif_bytes

JAWR_HEAD = (
    "<script>"
    "JAWR.loader.style('/bundles/css/sigaa_base.css', 'all');"
    "JAWR.loader.style('/css/ufrn_relatorio.css', 'all');"
    "JAWR.loader.style('/css/ufrn_print.css', 'print');"
    "</script>"
)


def _with_jawr(html: str) -> str:
    return html.replace(
        '<link rel="stylesheet" href="/shared/css/ufrn_relatorio.css">', JAWR_HEAD
    )


async def test_resolve_bundle_jawr_dinamicamente_e_reutiliza_cache(session):
    html_jawr = _with_jawr(ENROLLMENT)
    primeiro = await prepare_enrollment(session, html_jawr, "111")
    chamadas_iniciais = [call.args[0] for call in session.get_static.await_args_list]
    assert REPORT_JAWR_LOADER_PATH in chamadas_iniciais
    assert (
        "/shared/cssBundles/gzip_1664710823/bundles/css/sigaa_base.css"
        in chamadas_iniciais
    )
    assert "/shared/css/ufrn_relatorio.css" in chamadas_iniciais
    assert "/shared/css/ufrn_print.css" in chamadas_iniciais
    assert 'media="print"' in primeiro

    await prepare_enrollment(session, html_jawr, "111")
    assert session.get_static.await_count == len(chamadas_iniciais)


async def test_recarrega_loader_jawr_uma_vez_quando_hash_antigo_retorna_404():
    image = gif_bytes()
    loader_calls = 0
    requested: list[str] = []

    async def asset(path, **kwargs):
        nonlocal loader_calls
        requested.append(path)
        if path == REPORT_JAWR_LOADER_PATH:
            loader_calls += 1
            prefix = "/gzip_antigo/" if loader_calls == 1 else "/gzip_novo/"
            return httpx.Response(
                200,
                text=(
                    f'JAWR.loader.cssbundles=[r("/bundles/css/sigaa_base.css","{prefix}",[])];'
                    "JAWR.loader.cssmapping='/shared/cssBundles';"
                ),
            )
        if path == "/shared/cssBundles/gzip_antigo/bundles/css/sigaa_base.css":
            return httpx.Response(
                404, request=httpx.Request("GET", f"https://sigaa.unb.br{path}")
            )
        if path.endswith(".css"):
            return httpx.Response(
                200,
                text=f"/* {path} */ p{{color:blue}}",
                headers={"Content-Type": "text/css"},
            )
        return httpx.Response(200, content=image)

    session = AsyncMock(get_static=AsyncMock(side_effect=asset))
    # Pré-aquece o mapa JAWR com hash antigo para simular expiração apenas do CSS.
    await report_html._resolve_jawr_bundle(session, "/bundles/css/sigaa_base.css")
    assert loader_calls == 1

    html = await prepare_enrollment(session, _with_jawr(ENROLLMENT), "111")
    assert loader_calls == 2
    assert "/shared/cssBundles/gzip_novo/bundles/css/sigaa_base.css" in requested
    assert "color:blue" in html


@pytest.mark.parametrize(
    "loader_body",
    [
        "sem mapa algum",
        "JAWR.loader.cssbundles=[r('/bundles/css/outro.css','/gzip_1/',[])];",
        (
            "JAWR.loader.cssbundles=[r('/bundles/css/sigaa_base.css','/gzip_1/',[])];"
            "JAWR.loader.cssmapping='/outro/caminho';"
        ),
    ],
)
async def test_rejeita_loader_jawr_invalido_ou_fora_da_lista(loader_body):
    image = gif_bytes()

    async def asset(path, **kwargs):
        if path == REPORT_JAWR_LOADER_PATH:
            return httpx.Response(200, text=loader_body)
        if path.endswith(".css"):
            return httpx.Response(
                200, text="p{color:red}", headers={"Content-Type": "text/css"}
            )
        return httpx.Response(200, content=image)

    session = AsyncMock(get_static=AsyncMock(side_effect=asset))
    with pytest.raises(SigaaParseError):
        await prepare_enrollment(session, _with_jawr(ENROLLMENT), "111")


async def test_ignora_jawr_comentado_e_recursos_em_blocos_nao_imprimiveis(session):
    html = ENROLLMENT.replace(
        "</head>",
        "<script>/* JAWR.loader.style('/bundles/css/proibido.css', 'all'); */</script>"
        "<template><script>JAWR.loader.style('/bundles/css/proibido.css', 'all');</script></template>"
        "</head>",
    ).replace(
        "</body>",
        '<div class="naoImprimir"><img src="/shared/javascript/ext-1.1/docs/resources/print.gif"></div>'
        "</body>",
    )
    resultado = await prepare_enrollment(session, html, "111")
    paths = [call.args[0] for call in session.get_static.await_args_list]
    assert "/shared/javascript/ext-1.1/docs/resources/print.gif" not in paths
    assert BeautifulSoup(resultado, "lxml").select(".naoImprimir") == []


async def test_rejeita_css_imagem_e_loader_acima_do_limite(monkeypatch):
    monkeypatch.setattr(report_html, "_MAX_CSS_BYTES", 10)
    monkeypatch.setattr(report_html, "_MAX_IMAGE_BYTES", 10)
    monkeypatch.setattr(report_html, "_MAX_LOADER_BYTES", 10)
    image = gif_bytes()

    async def big_css(path, **kwargs):
        if path.endswith(".css"):
            return httpx.Response(
                200, text="p { color: red; }", headers={"Content-Type": "text/css"}
            )
        return httpx.Response(200, content=image)

    with pytest.raises(SigaaParseError, match="Folha de estilos excede"):
        await prepare_grades(
            AsyncMock(get_static=AsyncMock(side_effect=big_css)), GRADES, "111"
        )

    report_html.clear_asset_cache()
    monkeypatch.setattr(report_html, "_MAX_CSS_BYTES", 1024)
    with pytest.raises(SigaaParseError, match="Imagem do relatório excede"):
        await prepare_grades(
            AsyncMock(get_static=AsyncMock(side_effect=big_css)), GRADES, "111"
        )

    report_html.clear_asset_cache()
    monkeypatch.setattr(report_html, "_MAX_IMAGE_BYTES", 1024)

    async def big_loader(path, **kwargs):
        if path == REPORT_JAWR_LOADER_PATH:
            return httpx.Response(200, text="x" * 20)
        return await big_css(path, **kwargs)

    with pytest.raises(SigaaParseError, match="Loader JAWR excede"):
        await prepare_enrollment(
            AsyncMock(get_static=AsyncMock(side_effect=big_loader)),
            _with_jawr(ENROLLMENT),
            "111",
        )


async def test_rejeita_redirecionamento_e_estilo_jawr_desconhecido(session):
    html = GRADES.replace(
        "</head>",
        "<script>JAWR.loader.style('/bundles/css/desconhecido.css', 'all');</script></head>",
    )
    with pytest.raises(SigaaParseError, match="JAWR desconhecido"):
        await prepare_grades(session, html, "111")
    session.get_static.assert_not_called()

    async def redirect(path, **kwargs):
        return httpx.Response(302, headers={"Location": "/outro"})

    with pytest.raises(SigaaParseError, match="Redirecionamento"):
        await prepare_grades(
            AsyncMock(get_static=AsyncMock(side_effect=redirect)), GRADES, "111"
        )


async def test_rejeita_soma_de_recursos_incorporados_acima_do_limite(
    session, monkeypatch
):
    monkeypatch.setattr(report_html, "_MAX_INLINED_CHARS", 100)
    html = GRADES.replace(
        "</body>", '<img src="/shared/img/instituicao/ufrn.gif">' * 5 + "</body>"
    )
    with pytest.raises(SigaaParseError, match="Recursos incorporados excedem"):
        await prepare_grades(session, html, "111")
