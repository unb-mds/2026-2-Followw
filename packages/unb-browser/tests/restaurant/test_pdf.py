from datetime import date, timedelta

import pytest

from unb_browser import MenuSection, MenuSectionKey, UnbParseError
from unb_browser.restaurant import pdf
from unb_browser.restaurant.pdf import parse_menu

from .conftest import DARCY_PDF, FAZENDA_PDF, FIXTURES, cached_parse_menu


def test_celula_partida_pelos_icones_vira_um_item_so():
    menu = cached_parse_menu(DARCY_PDF)

    assert menu[0].lunch[3] == MenuSection(
        key=MenuSectionKey.MAIN_DISH,
        name="Prato principal padrão",
        items=("Carne de sol trinchada com cebola roxa",),
    )


def test_cada_pagina_vira_uma_refeicao_com_as_secoes_na_ordem_da_tabela():
    menu = cached_parse_menu(DARCY_PDF)

    assert [m.date.day for m in menu] == [14, 15, 16, 17, 18, 19, 20]
    assert [s.key for s in menu[0].breakfast] == [
        "drink",
        "bread",
        "extra",
        "spread",
        "complement",
        "complement_vegetarian",
        "complement_vegan",
        "fruit",
    ]
    assert [s.key for s in menu[0].lunch] == [
        "salad_1",
        "salad_2",
        "salad_dressing",
        "main_dish",
        "main_dish_vegetarian",
        "main_dish_vegan",
        "side_dish",
        "accompaniments",
        "dessert",
        "drink",
    ]
    assert [s.key for s in menu[0].dinner] == [
        "salad_1",
        "salad_2",
        "salad_dressing",
        "main_dish",
        "main_dish_vegetarian",
        "main_dish_vegan",
        "soup",
        "toast",
        "accompaniments",
        "dessert",
        "drink",
    ]


def test_celula_mesclada_vale_para_todos_os_dias_e_cada_linha_e_um_item():
    menu = cached_parse_menu(DARCY_PDF)

    assert {m.breakfast[0] for m in menu} == {
        MenuSection(
            key=MenuSectionKey.DRINK,
            name="Bebidas",
            items=("Leite integral OU Bebida de soja", "Café OU chá"),
        )
    }


def test_celula_vazia_nao_vira_secao():
    menu = cached_parse_menu(DARCY_PDF)

    assert menu[0].breakfast[2].items == ("Mingau de aveia",)
    assert "Opção extra" not in [s.name for s in menu[1].breakfast]


def test_refeicao_que_o_campus_nao_serve_vem_none():
    menu = cached_parse_menu(FAZENDA_PDF)

    assert [m.date.day for m in menu] == [14, 15, 16, 17, 18]
    assert all(m.dinner is None for m in menu)
    assert all(m.breakfast and m.lunch for m in menu)
    assert menu[-1].lunch[3].items == ("Peixe ao molho branco gratinado",)


def test_pdf_invalido_e_barulhento():
    with pytest.raises(UnbParseError):
        parse_menu(b"<html>nao e pdf</html>")


def test_datas_ligeiramente_abaixo_do_cabecalho_sao_reconhecidas():
    menu = cached_parse_menu((FIXTURES / "cardapio-darcy-28-09.pdf").read_bytes())
    assert len(menu) == 7
    assert menu[0].date == date(2026, 9, 28)
    assert menu[-1].date == date(2026, 10, 4)
    assert all(day.breakfast and day.lunch and day.dinner for day in menu)
    assert menu[0].breakfast[0].key == MenuSectionKey.DRINK
    assert "Leite integral ou Bebida de soja" in menu[0].breakfast[0].items


def test_datas_em_linha_propria_abaixo_de_composicao_nao_viram_itens():
    menu = cached_parse_menu((FIXTURES / "cardapio-darcy-12-10.pdf").read_bytes())

    assert [day.date for day in menu] == [
        date(2026, 10, 12) + timedelta(days=offset) for offset in range(7)
    ]
    assert all(day.breakfast and day.lunch and day.dinner for day in menu)
    assert menu[0].lunch[0] == MenuSection(
        key=MenuSectionKey.SALAD_1, name="Salada 1", items=("Alface roxa",)
    )
    assert menu[0].lunch[3].items == ("Carne de sol trinchada com cebola roxa",)


def test_gama_reconhece_categorias_com_palavras_quebradas_sem_perder_itens():
    menu = cached_parse_menu((FIXTURES / "cardapio-gama-28-09.pdf").read_bytes())

    assert [day.date for day in menu] == [
        date(2026, 9, 28),
        date(2026, 9, 29),
        date(2026, 9, 30),
        date(2026, 10, 1),
        date(2026, 10, 2),
    ]
    for day in menu:
        for meal in (day.breakfast, day.lunch, day.dinner):
            assert meal
            assert all(section.key is not None for section in meal)
        assert day.lunch[4].key == MenuSectionKey.MAIN_DISH_VEGETARIAN
        assert day.lunch[4].name == "Prato principal ovolactovegetariano"
        assert day.lunch[7].key == MenuSectionKey.ACCOMPANIMENTS
        assert day.lunch[7].name == "Acompanhamentos"
    assert [day.lunch[4].items for day in menu] == [
        ("Risoto de espinafre",),
        ("Croquete de soja com queijo",),
        ("Isca de soja ao sugo gratinada",),
        ("Bolinho de lentilha gratinado",),
        ("Ovos assados ao sugo",),
    ]
    assert menu[0].lunch[7].items == ("Arroz branco e integral Feijão carioca",)


@pytest.mark.parametrize(
    "label,key,name",
    [
        ("GUAR NIÇÃO", "side_dish", "Guarnição"),
        ("PANIFICA ÇÃO", "bread", "Panificação"),
        ("COMPLEMENTO PAD RÃO", "complement", "Complemento padrão"),
        ("CATEGORIA NOVA", None, "Categoria nova"),
    ],
)
def test_normalizacao_de_categoria_preserva_acentos_e_categorias_desconhecidas(
    label, key, name
):
    assert pdf._section(label, ["Alimento"]) == MenuSection(
        key=key, name=name, items=("Alimento",)
    )
