from datetime import date

import httpx
import pytest

from unb_browser import Campus, DailyMenu, UnbBrowser, UnbParseError
from unb_browser.config import RU_CAMPUS_URLS, RU_MENU_URL

from .conftest import DARCY_PDF, FAZENDA_PDF

PDFS = {
    "/wp-content/uploads/2026/09/Darcy-Ribeiro-Semana-04-14-9-a-20-9.pdf": DARCY_PDF,
    "/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf": FAZENDA_PDF,
}

PAGINA_RU = """
<html><body><main>
<h3 class="elementor-heading-title">Cardápio Darcy Ribeiro</h3>
<p><a href="http://ru.unb.br/wp-content/uploads/2026/09/Darcy-Ribeiro-Semana-04-14-9-a-20-9.pdf">ISM &#8211; 14/9/2026 A 20/9/2026</a></p>
<h3 class="elementor-heading-title">Cardápio Gama</h3>
<p></p>
<h3 class="elementor-heading-title">Cardápio Fazenda Água Limpa</h3>
<p><a href="/wp-content/uploads/2026/09/Darcy-Ribeiro-Semana-04-14-9-a-20-9.pdf">ISM &#8211; 14/9/2026 A 20/9/2026</a></p>
<p><a href="http://ru.unb.br/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf">ISM &#8211; 14/9/2026 A 18/9/2026</a></p>
<h3 class="elementor-heading-title">Horário de funcionamento</h3>
<p><a href="https://unb.br/images/Documentos/Estatuto.pdf">Estatuto</a></p>
</main></body></html>
"""

PAGINA_CAMPUS = """
<html><body><main>
<h1>Cardápio do Campus</h1>
<h2>Confira o cardápio da semana:</h2>
<h3>Últimas Notícias</h3>
<p><a href="https://unb.br/images/Documentos/Estatuto.pdf">Estatuto</a></p>
</main></body></html>
"""


class FakeRuSite:
    def __init__(
        self, page: str = PAGINA_RU, campus_pages: dict[str, str] | None = None
    ) -> None:
        self.page = page
        self.campus_pages = campus_pages or {}
        self.urls: list[str] = []

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        self.urls.append(url)
        if url == RU_MENU_URL:
            return httpx.Response(200, text=self.page)
        if url in RU_CAMPUS_URLS.values():
            return httpx.Response(200, text=self.campus_pages.get(url, PAGINA_CAMPUS))
        if request.url.path in PDFS:
            return httpx.Response(
                200,
                content=PDFS[request.url.path],
                headers={"content-type": "application/pdf"},
            )
        return httpx.Response(404)


def test_todos_os_campi_tem_pagina_dedicada_configurada():
    assert set(RU_CAMPUS_URLS) == set(Campus)


async def test_get_menu_junta_as_semanas_e_a_ultima_publicada_vence():
    site = FakeRuSite()
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [m.date.day for m in menu] == [14, 15, 16, 17, 18, 19, 20]
    # 14/9 a 18/9 vêm do PDF da Fazenda (sem jantar); 19/9 e 20/9, só do Darcy.
    assert [m.dinner is None for m in menu] == [True] * 5 + [False] * 2
    assert len(site.urls) == 3
    assert RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA] not in site.urls
    assert not any("Estatuto" in url for url in site.urls)


async def test_periodo_do_link_inclui_fim_de_semana_sem_refeicoes():
    site = FakeRuSite(
        PAGINA_RU.replace("14/9/2026 A 18/9/2026", "14/9/2026 A 20/9/2026")
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date.day for day in menu] == list(range(14, 21))
    assert all(day.breakfast and day.lunch for day in menu[:5])
    # A última publicação também substitui refeições antigas por ausência de serviço.
    assert menu[-2:] == (
        DailyMenu(date=date(2026, 9, 19)),
        DailyMenu(date=date(2026, 9, 20)),
    )


async def test_periodo_do_link_inclui_dias_ausentes_na_virada_do_mes():
    path = "/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf"
    site = FakeRuSite(
        f'<h3>Cardápio Fazenda Água Limpa</h3><a href="{path}">'
        "ISM – 13/9/2026 a 1/10/2026</a>"
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert len(menu) == 19
    assert menu[0] == DailyMenu(date=date(2026, 9, 13))
    assert menu[-1] == DailyMenu(date=date(2026, 10, 1))
    assert all(day.breakfast and day.lunch for day in menu[1:6])
    assert all(day == DailyMenu(date=day.date) for day in menu[6:])


async def test_link_sem_periodo_preserva_apenas_as_datas_do_pdf():
    site = FakeRuSite(
        PAGINA_RU.replace("ISM &#8211; 14/9/2026 A 18/9/2026", "Cardápio")
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date.day for day in menu] == list(range(14, 21))
    assert all(day.dinner is None for day in menu[:5])
    assert all(day.dinner for day in menu[5:])


@pytest.mark.parametrize(
    "period",
    ["31/9/2026 A 4/10/2026", "28/9/2026 A 32/10/2026", "4/10/2026 A 28/9/2026"],
)
async def test_periodo_invalido_no_link_e_barulhento(period):
    site = FakeRuSite(PAGINA_RU.replace("14/9/2026 A 18/9/2026", period))
    async with UnbBrowser(transport=site.transport) as browser:
        with pytest.raises(UnbParseError, match="Período"):
            await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)
    assert set(site.urls) == {RU_MENU_URL, RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]}


async def test_get_menu_aceita_o_nome_do_campus():
    site = FakeRuSite()
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu("Darcy Ribeiro")

    assert menu[0].date == date(2026, 9, 14)
    assert len(site.urls) == 2


async def test_get_menu_devolve_json():
    async with UnbBrowser(transport=FakeRuSite().transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.DARCY_RIBEIRO)

    data = menu[0].model_dump(mode="json")
    assert data["date"] == "2026-09-14"
    assert data["breakfast"][0] == {
        "key": "drink",
        "name": "Bebidas",
        "items": ["Leite integral OU Bebida de soja", "Café OU chá"],
    }
    assert data["lunch"][0] == {
        "key": "salad_1",
        "name": "Salada 1",
        "items": ["Alface roxa"],
    }
    assert data["dinner"][0] == {
        "key": "salad_1",
        "name": "Salada 1",
        "items": ["Alface lisa com agrião"],
    }


async def test_get_menu_campus_sem_semanas_publicadas_devolve_vazio():
    site = FakeRuSite()
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.GAMA)

    assert menu == ()
    assert set(site.urls) == {RU_MENU_URL, RU_CAMPUS_URLS[Campus.GAMA]}


async def test_timeout_na_dedicada_com_central_vazia_chega_ao_chamador():
    def responder(request):
        if str(request.url) == RU_CAMPUS_URLS[Campus.GAMA]:
            raise httpx.ReadTimeout("Página dedicada indisponível", request=request)
        return FakeRuSite()(request)

    async with UnbBrowser(transport=httpx.MockTransport(responder)) as browser:
        with pytest.raises(httpx.ReadTimeout, match="Página dedicada indisponível"):
            await browser.restaurant.get_menu(Campus.GAMA)


async def test_get_menu_campus_fora_da_pagina_e_barulhento():
    async with UnbBrowser(transport=FakeRuSite().transport) as browser:
        with pytest.raises(UnbParseError, match="Cardápio Planaltina"):
            await browser.restaurant.get_menu(Campus.PLANALTINA)


async def test_pagina_central_fora_do_ar_usa_a_pagina_dedicada():
    dedicada = """
    <h2>Confira o cardápio da semana:</h2>
    <a href="/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf">ISM – 14/9/2026 À 18/9/2026</a>
    """
    campus_url = RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]
    site = FakeRuSite(
        page="<html><body></body></html>", campus_pages={campus_url: dedicada}
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date.day for day in menu] == list(range(14, 19))


async def test_pagina_dedicada_sem_secao_mantem_a_central_desatualizada(monkeypatch):
    monkeypatch.setattr(
        "unb_browser.restaurant.resource._today", lambda: date(2026, 9, 21)
    )
    campus_url = RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]
    site = FakeRuSite(
        campus_pages={campus_url: "<html><body><h1>RU</h1></body></html>"}
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date.day for day in menu] == list(range(14, 21))
    assert campus_url in site.urls


async def test_pagina_central_e_dedicada_quebradas_levantam_o_erro_da_central():
    campus_url = RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]
    site = FakeRuSite(
        page="<html><body></body></html>",
        campus_pages={campus_url: "<html><body><h1>RU</h1></body></html>"},
    )
    async with UnbBrowser(transport=site.transport) as browser:
        with pytest.raises(UnbParseError, match="Cardápio Fazenda Água Limpa"):
            await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)


async def test_pagina_dedicada_vence_pagina_central(monkeypatch):
    monkeypatch.setattr(
        "unb_browser.restaurant.resource._today", lambda: date(2026, 9, 21)
    )
    central = """
    <h3>Cardápio Fazenda Água Limpa</h3>
    <a href="/wp-content/uploads/2026/09/Darcy-Ribeiro-Semana-04-14-9-a-20-9.pdf">ISM – 14/9/2026 À 20/9/2026</a>
    """
    dedicada = """
    <h2>Confira o cardápio da semana:</h2>
    <a href="/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf">ISM – 14/9/2026 À 18/9/2026</a>
    <h3>Últimas Notícias</h3>
    <a href="https://unb.br/images/Documentos/Estatuto.pdf">Estatuto</a>
    """
    campus_url = RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]
    site = FakeRuSite(page=central, campus_pages={campus_url: dedicada})
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date.day for day in menu] == list(range(14, 21))
    assert all(day.dinner is None for day in menu[:5])
    assert all(day.dinner for day in menu[5:])
    assert not any("Estatuto" in url for url in site.urls)


async def test_url_repetida_entre_paginas_e_baixada_uma_vez(monkeypatch):
    monkeypatch.setattr(
        "unb_browser.restaurant.resource._today", lambda: date(2026, 9, 19)
    )
    url = (
        "http://ru.unb.br/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf"
    )
    campus_url = RU_CAMPUS_URLS[Campus.FAZENDA_AGUA_LIMPA]
    site = FakeRuSite(
        page=f'<h3>Cardápio Fazenda Água Limpa</h3><a href="{url}">ISM – 14/9/2026 À 18/9/2026</a>',
        campus_pages={
            campus_url: f'<h2>Confira o cardápio da semana:</h2><a href="{url}">ISM – 14/9/2026 À 20/9/2026</a>'
        },
    )
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert len(menu) == 7
    assert menu[-2:] == (
        DailyMenu(date=date(2026, 9, 19)),
        DailyMenu(date=date(2026, 9, 20)),
    )
    assert [u for u in site.urls if u.endswith(".pdf")] == [url]


async def test_periodo_com_crase_ignora_dias_vazios_quando_pdf_e_de_outra_semana():
    central = """
    <h3>Cardápio Fazenda Água Limpa</h3>
    <a href="/wp-content/uploads/2026/09/Fazenda-Semana-04-14-9-a-20-9.pdf">ISM – 30/11/2026 À 06/12/2026</a>
    """
    site = FakeRuSite(page=central)
    async with UnbBrowser(transport=site.transport) as browser:
        menu = await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)

    assert [day.date for day in menu] == [
        date(2026, 9, 14),
        date(2026, 9, 15),
        date(2026, 9, 16),
        date(2026, 9, 17),
        date(2026, 9, 18),
    ]


async def test_get_menu_campus_desconhecido_levanta_value_error():
    async with UnbBrowser(transport=FakeRuSite().transport) as browser:
        with pytest.raises(ValueError):
            await browser.restaurant.get_menu("Asa Norte")


async def test_pagina_do_ru_fora_do_ar_chega_ao_chamador_como_erro_http():
    def site(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    async with UnbBrowser(transport=httpx.MockTransport(site)) as browser:
        with pytest.raises(httpx.HTTPStatusError):
            await browser.restaurant.get_menu(Campus.DARCY_RIBEIRO)


async def test_um_pdf_fora_do_ar_derruba_o_cardapio_inteiro():
    pdf_quebrado = next(iter(PDFS))
    site = FakeRuSite()

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == pdf_quebrado:
            return httpx.Response(404)
        return site(request)

    async with UnbBrowser(transport=httpx.MockTransport(handle)) as browser:
        with pytest.raises(httpx.HTTPStatusError):
            await browser.restaurant.get_menu(Campus.FAZENDA_AGUA_LIMPA)


@pytest.mark.parametrize("error", [httpx.ConnectError, httpx.ReadTimeout])
async def test_falha_de_rede_no_ru_chega_ao_chamador_como_erro_do_httpx(error):
    def site(request: httpx.Request) -> httpx.Response:
        raise error("site do RU fora do ar", request=request)

    async with UnbBrowser(transport=httpx.MockTransport(site)) as browser:
        with pytest.raises(error):
            await browser.restaurant.get_menu(Campus.DARCY_RIBEIRO)
