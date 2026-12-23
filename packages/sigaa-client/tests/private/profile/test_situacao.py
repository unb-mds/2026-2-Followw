import httpx
import pytest

from sigaa_client import SigaaClient


def _dashboard(row: str) -> str:
    return f"""<html><body><div id="perfil-docente">
<div class="info-docente"><span class="nome">FULANO DE TAL</span></div>
<table>
<tr><td>Matrícula:</td><td>251000000</td></tr>
<tr><td>Curso:</td><td>ENGENHARIA/FCTE - Bacharelado</td></tr>
<tr><td>Nível:</td><td>Graduação</td></tr>
{row}
</table></div></body></html>"""


async def _status(row: str) -> str | None:
    transport = httpx.MockTransport(lambda _: httpx.Response(200, text=_dashboard(row)))
    async with SigaaClient(session_token="tok", transport=transport) as client:
        return (await client.profile.get_profile()).status


@pytest.mark.parametrize(
    ("sigaa", "esperado"),
    [
        ("ATIVO", "active"),
        ("CANCELADO", "canceled"),
        ("CONCLUÍDO", "finished"),
        ("FORMANDO", "FORMANDO"),
    ],
)
async def test_traduz_o_status_do_perfil(sigaa: str, esperado: str) -> None:
    assert await _status(f"<tr><td>Status:</td><td> {sigaa} </td></tr>") == esperado


async def test_perfil_sem_status_retorna_none() -> None:
    assert await _status("") is None
