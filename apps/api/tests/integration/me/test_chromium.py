import asyncio
import os
import re
from io import BytesIO

import pytest
from pypdf import PdfReader

from api.pdf import render_pdf

pytestmark = pytest.mark.skipif(
    os.getenv("TEST_CHROMIUM") != "1", reason="Requer Chromium com CDP privado"
)


async def test_verdana_preserva_a_quebra_dos_horarios_do_atestado():
    pdf = await render_pdf("""
        <!doctype html><style>
        body { font: 10px Verdana, sans-serif }
        div { width: 70px }
        </style>
        <b>Horários</b><div>12:00 - 12:55</div>
    """)
    page = PdfReader(BytesIO(pdf)).pages[0]
    fonts = page["/Resources"]["/Font"]
    names = {font.get_object()["/BaseFont"].split("+")[-1] for font in fonts.values()}
    assert names == {"Verdana", "Verdana-Bold"}
    assert page.extract_text().splitlines() == ["Horários", "12:00 -", "12:55"]


def _html(name: str, count: int) -> str:
    rows = "".join(f"<tr><td>{name}</td><td>MAT{i:03}</td></tr>" for i in range(count))
    return f"""<html lang="pt-BR"><head><style>
    @page {{size: A4 portrait; margin: 10mm}}
    td {{height: 32px}}
    </style></head><body>
    <table><thead><tr><th>Aluno</th><th>Código</th></tr></thead>
    <tbody>{rows}</tbody></table>
    <script>document.body.textContent = 'SCRIPT'</script></body></html>"""


async def test_chromium_isola_alunos_preserva_texto_e_marca_tabelas():
    short, long = await asyncio.gather(
        render_pdf(_html("Ana", 2)), render_pdf(_html("Beto", 80))
    )
    for pdf, name, other, count in [
        (short, "Ana", "Beto", 2),
        (long, "Beto", "Ana", 80),
    ]:
        reader = PdfReader(BytesIO(pdf))
        assert reader.root_object["/MarkInfo"]["/Marked"]
        assert "/StructTreeRoot" in reader.root_object
        assert b"/Table" in pdf and b"/TD" in pdf
        assert (len(reader.pages) == 1) == (count == 2)
        for page in reader.pages:
            assert float(page.mediabox.width) == pytest.approx(595, abs=2)
            assert float(page.mediabox.height) == pytest.approx(842, abs=2)
        text = " ".join(page.extract_text() for page in reader.pages)
        assert name in text and other not in text and "SCRIPT" not in text
        assert re.findall(r"MAT\d{3}", text) == [f"MAT{i:03}" for i in range(count)]
