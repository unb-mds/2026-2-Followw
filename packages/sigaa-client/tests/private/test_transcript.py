from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from sigaa_client import SigaaParseError
from sigaa_client.private.documents import Documents
from sigaa_client.private.transcript import parse_transcript

# PDF sintético com as colunas do SIGAA; as linhas DISP seguem o formato das CUMP.
HISTORICO = Path(__file__).resolve().parents[1] / "fixtures" / "historico.pdf"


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


async def test_le_todos_os_componentes_em_multiplas_paginas(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "Ano/Período Componente Curricular CH   Turma   Freq %   Nota   Situação",
            "Letivo",
            "2024.1 ENADE > INGRESSANTE REGULAR NO ENADE 0 -- -- --- --",
            "2024.1 * MAT0001 Álgebra 60 01 40,0 MI REP",
            "Dr. FULANO DE TAL (60h)",
            "2024.2 * MAT0001 Álgebra 60 01 80,0 MM APR",
            "-- MAT0011 Humanidades 60 -- -- - CUMP",
            "-- # MAT0002 Geometria 60 -- -- -- CUMP",
            "TUTORIA - FACULDADE DE CIÊNCIAS E",
            "2024.2 # ABCD0015 ENGENHARIAS 60 -- -- -- APR",
            "Dra. DOCENTE EXEMPLO (1h)",
            "2024.2 MAT0003 Cálculo 60 01 80,0 - MATR",
            "Para verificar a autenticidade deste documento Página 1 de 2",
            "e o código de verificação: abc123",
            "Histórico Escolar - Emitido em: 16/12/2026 às 03:19",
        ],
        [
            "Componentes Curriculares Cursados/Cursando",
            "CH      Turma      Freq %       Nota      Situação",
            "Letivo",
            "Dr. DOCENTE QUEBRADO DA PAGINA ANTERIOR (90h)",
            "2025.1 ENADE > INGRESSANTE REGULAR NO ENADE 0 -- -- --- DISP",
            "-- ENADE CONCLUINTE 0 -- -- --- CUMP",
            "§ MAT0004 Estatística 60 -- -- -- DISP",
            "2025.2 e MAT0005 Lógica 60 -- -- MS CUMP",
            "MÓD 2 - TRANS",
            "COMPLEXIDADE: REC",
            "TCC1",
            "2025.2 MAT0007 Dr. PRIMEIRO (30h), Dr. SEGUNDO 60 02 75,0 SR REPF",
            "SOBRENOME (30h)",
            "2025.2 MAT0008 60 01 50,0 II REPMF",
            "2025.2 MAT0009 Redes 60 01 -- - TRANC",
            "2025.2 & MAT0010 Compiladores 60 01 -- - CANC",
            "2025.2 # MAT0012 Monitoria 30 -- -- -- MATR",
            "2025.2 MAT0014 Estatística 60 01 100,0 - ESP",
            "Legenda",
            "MAT0006 Fora da tabela 60 -- -- -- CUMP",
        ],
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))

    result = await Documents(AsyncMock()).get_transcript("251000000")

    assert result.components[4].hours == 60
    assert result.components[0].classroom_number == "01"
    assert result.components[4].classroom_number is None
    assert result.components[8].classroom_number == "02"
    assert (result.curriculum_code, result.valid_from) == ("6360/2", "2024.2")
    assert [
        (item.semester, item.code, item.status, item.grade)
        for item in result.components
    ] == [
        ("2024.1", "MAT0001", "REP", "MI"),
        ("2024.2", "MAT0001", "APR", "MM"),
        (None, "MAT0011", "CUMP", None),
        (None, "MAT0002", "CUMP", None),
        ("2024.2", "ABCD0015", "APR", None),
        ("2024.2", "MAT0003", "MATR", None),
        (None, "MAT0004", "DISP", None),
        ("2025.2", "MAT0005", "CUMP", "MS"),
        ("2025.2", "MAT0007", "REPF", "SR"),
        ("2025.2", "MAT0008", "REPMF", "II"),
        ("2025.2", "MAT0009", "TRANC", None),
        ("2025.2", "MAT0010", "CANC", None),
        ("2025.2", "MAT0012", "MATR", None),
        ("2025.2", "MAT0014", "ESP", None),
    ]


async def test_rejeita_historico_de_outra_matricula(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH   Turma   Freq %   Nota   Situação",
            "-- # MAT0002 Geometria 60 -- -- -- CUMP",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    with pytest.raises(SigaaParseError, match="não confere") as exc:
        await Documents(AsyncMock()).get_transcript("999999999")
    assert exc.value.pdf_excerpt is None


async def test_rejeita_pdf_sem_estrutura_do_historico(monkeypatch):
    monkeypatch.setattr(
        Documents,
        "get_transcript_pdf",
        AsyncMock(return_value=_pdf(["Outro documento"])),
    )
    with pytest.raises(SigaaParseError, match="histórico acadêmico"):
        await Documents(AsyncMock()).get_transcript("251000000")


async def test_historico_sem_componentes_retorna_tupla_vazia(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6271/-2 - 2010.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH   Turma   Freq %   Nota   Situação",
            "2025.1 ENADE > INGRESSANTE REGULAR NO ENADE 0 -- -- --- --",
            "Legenda",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    result = await Documents(AsyncMock()).get_transcript("251000000")
    assert result.components == ()
    assert result.curriculum_code == "6271/-2"


@pytest.mark.parametrize(
    "resultado", ["MI REP", "II REPF", "II REPMF", "SR APR", "SR REPF"]
)
def test_frequencia_negativa_apenas_em_reprovacao_ou_sr(resultado):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH Turma Freq % Nota Situação",
            f"2022.2 MAT0001 Cálculo 90 01 -10,0 {resultado}",
            "Legenda",
        ]
    )
    (item,) = parse_transcript(pdf, "251000000").components
    assert (item.hours, item.classroom_number, item.grade, item.status) == (
        90,
        "01",
        *resultado.split(),
    )


@pytest.mark.parametrize("coluna", ["Nota", "Menção"])
async def test_le_apenas_a_coluna_de_mencao_do_historico(monkeypatch, coluna):
    def linha(codigo, frequencia, mencao, situacao):
        return f"{codigo:<11} {'Estatística':<16} 60   --      {frequencia:<7} {mencao:<7} {situacao}"

    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            linha("Código", "Freq %", coluna, "Situação"),
            linha("MAT0001", "100,0", "", "DISP"),
            linha("MAT0002", "85,0", "--", "CUMP"),
            linha("MAT0003", "92,0", "MS", "CUMP"),
            "Legenda",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))

    result = await Documents(AsyncMock()).get_transcript("251000000")

    assert [(item.code, item.grade) for item in result.components] == [
        ("MAT0001", None),
        ("MAT0002", None),
        ("MAT0003", "MS"),
    ]


@pytest.mark.parametrize(
    ("linhas", "erro"),
    [
        ([], "incompleta"),
        (["MAT0001 Cálculo 60 -- -- - CUMP"], "incompleta"),
        (["MAT0001 Cálculo 60 -- -- -", "DISP", "Legenda"], "Componente inválido"),
        (["CUMP", "Legenda"], "Componente inválido"),
        (["APR", "Legenda"], "Componente inválido"),
        (["MAT0001 Cálculo CUMP", "Legenda"], "Componente inválido"),
        (["MAT0001 Cálculo 60 01 -1,0 SS APR", "Legenda"], "Componente inválido"),
        (["MAT0001 Cálculo 60 01 -1,0 - MATR", "Legenda"], "Componente inválido"),
        (["MAT0001 Cálculo 60 01 --1,0 SR REPF", "Legenda"], "Componente inválido"),
        (["MAT0001 Cálculo 60 01 100,0 SS", "Legenda"], "Situação inválida"),
        (["MAT0001 Cálculo 60 -- -- - FOO", "Legenda"], "Situação inválida"),
        (["MAT0001 Cálculo 60 -- -- XX DISP", "Legenda"], "Menção inválida"),
    ],
)
async def test_rejeita_tabela_incompleta_ou_inconsistente(monkeypatch, linhas, erro):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH Turma Freq % Nota Situação",
            *linhas,
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    with pytest.raises(SigaaParseError, match=erro):
        await Documents(AsyncMock()).get_transcript("251000000")


async def test_rejeita_curriculo_ausente(monkeypatch):
    pdf = _pdf(["Matrícula: 251000000", "Componentes Curriculares Cursados/Cursando"])
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    with pytest.raises(SigaaParseError, match="Currículo ausente") as exc:
        await Documents(AsyncMock()).get_transcript("251000000")
    assert exc.value.pdf_excerpt is None


@pytest.mark.parametrize(
    ("continuacao", "vigencia"),
    [("Reconhecimento do Curso: Portaria MEC", None), ("2021.2", "2021.2")],
)
def test_curriculo_com_vigencia_ausente_ou_na_linha_seguinte(continuacao, vigencia):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 60836/2 -",
            continuacao,
            "Componentes Curriculares Cursados/Cursando",
            "Nota Situação",
            "Legenda",
        ]
    )
    result = parse_transcript(pdf, "251000000")
    assert (result.curriculum_code, result.valid_from) == ("60836/2", vigencia)


def test_ano_sem_periodo_preserva_aprovacao_sem_inventar_semestre():
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "Nota Situação",
            "2017. LET0071 Leitura Crítica 30 A 100,0 SS APR",
            "Legenda",
        ]
    )
    [item] = parse_transcript(pdf, "251000000").components
    assert item.semester is None
    assert (item.code, item.hours, item.classroom_number) == ("LET0071", 30, "A")
    assert (item.grade, item.status) == ("SS", "APR")


def test_curriculo_fora_do_formato_mostra_so_o_campo_original():
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Nome: Maria Silva     Currículo: 6360/-2 - 2024/2",
            "Componentes Curriculares Cursados/Cursando",
        ]
    )
    with pytest.raises(SigaaParseError, match="Currículo fora do formato") as exc:
        parse_transcript(pdf, "251000000")
    assert exc.value.pdf_line == 2
    assert exc.value.pdf_excerpt == "Currículo: 6360/-2 - 2024/2"


@pytest.mark.parametrize(
    ("linhas", "numero", "trecho"),
    [
        (
            "Matriz curricular:\n  ABC-5 – 2025/2",
            2,
            "Matriz curricular:\n  ABC-5 – 2025/2",
        ),
        ("Currículo: 6360/2 - 2024.2", 4, "CH Turma Freq % Nota Situação"),
    ],
)
def test_diagnostico_de_campos_quebrados_e_tabela_sem_fim(
    monkeypatch, linhas, numero, trecho
):
    texto = (
        f"Matrícula: 251000000\n{linhas}\nComponentes Curriculares Cursados/Cursando\n"
        "CH Turma Freq % Nota Situação\n\n"
    )
    monkeypatch.setattr(
        "sigaa_client.private.transcript.extract_text", lambda *a, **kw: texto
    )
    with pytest.raises(SigaaParseError) as exc:
        parse_transcript(b"", "251000000")
    assert exc.value.pdf_line == numero
    assert exc.value.pdf_excerpt == trecho


def test_linha_longa_preserva_codigo_e_colunas_finais(monkeypatch):
    texto = (
        "Matrícula: 251000000\nCurrículo: 6360/2 - 2024.2\n"
        "Componentes Curriculares Cursados/Cursando\nNota Situação\n"
        f"MAT1234 {'Álgebra ' * 80} 93,5% MS APR\nLegenda"
    )
    monkeypatch.setattr(
        "sigaa_client.private.transcript.extract_text", lambda *a, **kw: texto
    )
    with pytest.raises(SigaaParseError) as exc:
        parse_transcript(b"", "251000000")
    trecho = exc.value.pdf_excerpt
    assert len(trecho) == 240
    assert trecho.startswith("MAT1234 ") and trecho.endswith("93,5% MS APR")
    assert "…" in trecho


@pytest.mark.parametrize(
    ("colunas", "horas", "turma"),
    [
        ("60 01 100,0 - MATR", 60, "01"),
        ("30 06 -- - TRANC", 30, "06"),
        ("90 02 95,5% -- MATR", 90, "02"),
        ("60 03 100,0    DISP", 60, "03"),
        ("60   01     --              APR", 60, "01"),
        ("60   --     --              CUMP", 60, None),
    ],
)
def test_sem_mencao_nao_confunde_turma_numerica_com_carga_horaria(
    colunas, horas, turma
):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH Turma Freq % Nota Situação",
            f"2026.2 MAT0001 Cálculo 1 {colunas}",
            "Legenda",
        ]
    )
    [item] = parse_transcript(pdf, "251000000").components
    assert item.hours == horas
    assert item.classroom_number == turma
    assert item.grade is None


def test_situacao_separada_por_tabulacao(monkeypatch):
    from sigaa_client.private import transcript

    text = """Matrícula: 251000000
Currículo: 6360/2 - 2024.2
Componentes Curriculares Cursados/Cursando
CH Turma Freq % Nota Situação
MAT0001 Cálculo 60 -- -- -\tCUMP
Legenda"""
    monkeypatch.setattr(transcript, "extract_text", lambda *args, **kwargs: text)
    result = transcript.parse_transcript(b"", "251000000")
    assert [item.code for item in result.components] == ["MAT0001"]


async def test_preserva_linhas_repetidas_do_mesmo_componente(monkeypatch):
    pdf = _pdf(
        [
            "Matrícula: 251000000",
            "Currículo: 6360/2 - 2024.2",
            "Componentes Curriculares Cursados/Cursando",
            "CH Turma Freq % Nota Situação",
            "MAT0001 Cálculo 60 -- -- - DISP",
            "MAT0001 Cálculo 60 -- -- - CUMP",
            "Legenda",
        ]
    )
    monkeypatch.setattr(Documents, "get_transcript_pdf", AsyncMock(return_value=pdf))
    result = await Documents(AsyncMock()).get_transcript("251000000")
    assert [(item.code, item.status) for item in result.components] == [
        ("MAT0001", "DISP"),
        ("MAT0001", "CUMP"),
    ]


def test_le_o_pdf_de_exemplo_do_historico():
    result = parse_transcript(HISTORICO.read_bytes(), "251000000")

    assert (result.curriculum_code, result.valid_from) == ("6360/2", "2024.2")
    assert [
        (item.semester, item.code, item.status, item.grade)
        for item in result.components
    ] == [
        ("2024.1", "MAT0001", "REP", "MI"),
        ("2024.2", "MAT0001", "APR", "MM"),
        ("2024.2", "MAT0003", "APR", "SS"),
        ("2024.2", "ABCD0015", "APR", None),
        ("2025.1", "MAT0005", "APR", "MS"),
        ("2025.1", "MAT0007", "REPF", "SR"),
        ("2025.1", "MAT0008", "REPMF", "II"),
        ("2025.2", "MAT0009", "TRANC", None),
        ("2025.2", "MAT0010", "CANC", None),
        ("2025.2", "MAT0004", "CUMP", "MS"),
        (None, "MAT0011", "CUMP", None),
        (None, "MAT0002", "CUMP", None),
        (None, "MAT0013", "DISP", None),
        ("2026.1", "MAT0012", "MATR", None),
    ]


def test_pdf_de_exemplo_rejeita_outra_matricula():
    with pytest.raises(SigaaParseError, match="não confere"):
        parse_transcript(HISTORICO.read_bytes(), "999999999")
