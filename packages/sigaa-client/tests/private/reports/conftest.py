from unittest.mock import AsyncMock

import httpx
import pytest

from sigaa_client.config import REPORT_JAWR_LOADER_PATH
from sigaa_client.private.report_html import clear_asset_cache

from .helpers import JAWR_LOADER, gif_bytes


@pytest.fixture(autouse=True)
def _limpar_cache_de_recursos():
    clear_asset_cache()
    yield
    clear_asset_cache()


@pytest.fixture
def session():
    image = gif_bytes()

    async def asset(path, **kwargs):
        if path == REPORT_JAWR_LOADER_PATH:
            return httpx.Response(200, text=JAWR_LOADER)
        if path.endswith(".css"):
            return httpx.Response(
                200,
                text="""p {color: red; background: url(https://externo.invalid);
                    /*width: expression(document.body.clientWidth);*/
                }""",
                headers={"Content-Type": "text/css"},
            )
        return httpx.Response(200, content=image)

    return AsyncMock(get_static=AsyncMock(side_effect=asset))
