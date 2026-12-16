from io import BytesIO
from unittest.mock import AsyncMock

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from sigaa_client import SigaaParseError
from sigaa_client.private.documents import Documents


def _pdf(*pages):
    writer = PdfWriter()
    for lines in pages:
        page = writer.add_blank_page(width=750, height=842)
        page[NameObject("/Resources")] = DictionaryObject(
            {
                NameObject("/Font"): DictionaryObject(
                    {
                        NameObject("/F1"): DictionaryObject(
                            {
                                NameObject("/Type"): NameObject("/Font"),
                                NameObject("/Subtype"): NameObject("/Type1"),
                                NameObject("/BaseFont"): NameObject("/Helvetica"),
                                NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
                            }
                        )
                    }
                )
            }
        )
        content = DecodedStreamObject()
        content.set_data(
            (
                "BT /F1 10 Tf 35 800 Td 16 TL\n"
                + "\n".join(f"<{line.encode('cp1252').hex()}> Tj T*" for line in lines)
                + "\nET"
            ).encode("ascii")
        )
        page.replace_contents(content)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


async def test_le_componentes_cump_em_multiplas_paginas(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "2024.1 * MAT0001 Álgebra 60 01 80,0 MM APR",
            "-- # MAT0002 Geometria 60 -- -- -- CUMP",
            "2024.2 MAT0003 Cálculo 60 01 80,0 -- MATR",
        ],
        [
            "Componentes Curriculares Cursados/Cursando",
            "MAT0004 Estatística 60 -- -- -- DISP",
            "MAT0005 Lógica 60 -- -- MS CUMP",
            "Legenda",
            "MAT0006 Fora da tabela 60 -- -- -- CUMP",
        ],
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))

    result = await Documents(AsyncMock()).get_transcript("251000000")

    assert (result.curriculum_code, result.valid_from) == ("6360/2", "2024.2")
    assert [(item.code, item.status, item.grade) for item in result.components] == [
        ("MAT0002", "CUMP", None),
        ("MAT0004", "DISP", None),
        ("MAT0005", "CUMP", "MS"),
    ]


async def test_rejeita_historico_de_outra_matricula(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "-- # MAT0002 Geometria 60 -- -- -- CUMP",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    with pytest.raises(SigaaParseError, match="não confere"):
        await Documents(AsyncMock()).get_transcript("999999999")


async def test_rejeita_pdf_sem_estrutura_do_historico(monkeypatch):
    monkeypatch.setattr(
        Documents,
        "get_transcript_pdf",
        AsyncMock(return_value=_pdf(["Outro documento"])),
    )
    with pytest.raises(SigaaParseError, match="histórico acadêmico"):
        await Documents(AsyncMock()).get_transcript("251000000")


async def test_historico_sem_aproveitamentos_ou_dispensas(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6271/-2 - 2010.2",
            "Componentes Curriculares Cursados/Cursando",
            "MAT0001 Álgebra 60 01 80,0 MM APR",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    result = await Documents(AsyncMock()).get_transcript("251000000")
    assert result.components == ()
    assert result.curriculum_code == "6271/-2"


async def test_le_apenas_a_coluna_de_mencao_do_historico(monkeypatch):
    def linha(codigo, frequencia, mencao, situacao):
        return f"{codigo:<11} {'Estatística':<16} 60   --      {frequencia:<7} {mencao:<7} {situacao}"

    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            linha("Código", "Freq.", "Menção", "Situação"),
            linha("MAT0001", "100,0", "", "DISP"),
            linha("MAT0002", "85,0", "--", "CUMP"),
            linha("MAT0003", "92,0", "MS", "CUMP"),
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))

    result = await Documents(AsyncMock()).get_transcript("251000000")

    assert [(item.code, item.grade) for item in result.components] == [
        ("MAT0001", None),
        ("MAT0002", None),
        ("MAT0003", "MS"),
    ]
