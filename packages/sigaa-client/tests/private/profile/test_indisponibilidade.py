import httpx
import pytest

from sigaa_client import SigaaClient, SigaaParseError
from sigaa_client.exceptions import ProfileUnavailable

_ERRO_INTERNO = """
<div id="painel-erro">
  <div id="mensagem-erro"><h3>Comportamento Inesperado!</h3></div>
</div>
"""


@pytest.mark.parametrize(
    ("pagina", "erro"),
    [
        (_ERRO_INTERNO, ProfileUnavailable),
        (
            _ERRO_INTERNO.replace("Comportamento Inesperado!", "Outro aviso"),
            SigaaParseError,
        ),
        ("<h3>Comportamento Inesperado!</h3>", SigaaParseError),
    ],
)
async def test_perfil_distingue_erro_interno_do_sigaa_de_layout_desconhecido(
    pagina, erro
):
    transport = httpx.MockTransport(lambda _: httpx.Response(200, text=pagina))
    async with SigaaClient(session_token="tok", transport=transport) as client:
        with pytest.raises(erro):
            await client.profile.get_profile()
