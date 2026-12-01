import functools
from datetime import date
from pathlib import Path

import pytest

from unb_browser.restaurant.pdf import parse_menu

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"

# Café, almoço e jantar de 14/9 a 20/9, com os ícones de alérgenos dentro de
# retângulos brancos que partem as células.
DARCY_PDF = (FIXTURES / "cardapio-darcy.pdf").read_bytes()
# Café e almoço de 14/9 a 18/9, sem jantar.
FAZENDA_PDF = (FIXTURES / "cardapio-fazenda.pdf").read_bytes()

# O parse é puro e caro: cada PDF passa pelo pdfplumber uma vez por processo.
cached_parse_menu = functools.cache(parse_menu)


@pytest.fixture(autouse=True)
def _parse_em_cache(monkeypatch):
    monkeypatch.setattr("unb_browser.restaurant.resource.parse_menu", cached_parse_menu)


@pytest.fixture(autouse=True)
def _hoje(monkeypatch):
    monkeypatch.setattr(
        "unb_browser.restaurant.resource._today", lambda: date(2026, 9, 16)
    )
