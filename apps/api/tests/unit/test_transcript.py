import pytest
from sigaa_client import (
    ClassroomGrade,
    Grade,
    SigaaParseError,
    Transcript,
    TranscriptComponent,
    TranscriptStatus,
)

from api.modules.me.transcript import completed_components, transcript_grades


def _transcript(*components: TranscriptComponent) -> Transcript:
    return Transcript(
        curriculum_code="100/1", valid_from="2020.1", components=components
    )


def test_filtra_apenas_cump_e_disp_e_descarta_demais_situacoes():
    result = completed_components(
        _transcript(
            TranscriptComponent(
                code="A", status=TranscriptStatus.REP, grade=Grade.MI, semester="2024.1"
            ),
            TranscriptComponent(
                code=" a ", status=TranscriptStatus.CUMP, grade=Grade.MS
            ),
            TranscriptComponent(
                code="A",
                status=TranscriptStatus.CUMP,
                grade=Grade.MS,
                semester="2024.2",
            ),
            TranscriptComponent(code="B", status=TranscriptStatus.DISP),
            TranscriptComponent(
                code="C", status=TranscriptStatus.APR, grade=Grade.SS, semester="2024.2"
            ),
            TranscriptComponent(
                code="D", status=TranscriptStatus.MATR, semester="2025.1"
            ),
            TranscriptComponent(
                code="E",
                status=TranscriptStatus.REPF,
                grade=Grade.SR,
                semester="2024.1",
            ),
            TranscriptComponent(
                code="F",
                status=TranscriptStatus.REPMF,
                grade=Grade.II,
                semester="2024.1",
            ),
            TranscriptComponent(
                code="G", status=TranscriptStatus.TRANC, semester="2024.1"
            ),
            TranscriptComponent(
                code="H", status=TranscriptStatus.CANC, semester="2024.1"
            ),
        )
    )

    assert {code: (item.status, item.grade) for code, item in result.items()} == {
        "A": (TranscriptStatus.CUMP, Grade.MS),
        "B": (TranscriptStatus.DISP, None),
    }


@pytest.mark.parametrize(
    "components",
    [
        (
            TranscriptComponent(code="MAT0001", status=TranscriptStatus.DISP),
            TranscriptComponent(code="mat0001", status=TranscriptStatus.CUMP),
        ),
        (
            TranscriptComponent(
                code="MAT0001", status=TranscriptStatus.CUMP, grade=Grade.MS
            ),
            TranscriptComponent(
                code="MAT0001", status=TranscriptStatus.CUMP, grade=Grade.SS
            ),
        ),
    ],
)
def test_rejeita_cump_ou_disp_ambiguo(components):
    with pytest.raises(SigaaParseError, match="ambíguo"):
        completed_components(_transcript(*components))


def test_extrai_apenas_mencoes_consolidadas_sem_conflito():
    result = transcript_grades(
        _transcript(
            TranscriptComponent(
                code="mat0001",
                status=TranscriptStatus.REP,
                grade=Grade.MI,
                semester="2024.1",
            ),
            TranscriptComponent(
                code="MAT0001",
                status=TranscriptStatus.APR,
                grade=Grade.MS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0001",
                status=TranscriptStatus.APR,
                grade=Grade.MS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0002",
                status=TranscriptStatus.REPF,
                grade=Grade.SR,
                semester="2024.1",
            ),
            TranscriptComponent(
                code="MAT0003",
                status=TranscriptStatus.REPMF,
                grade=Grade.II,
                semester="2024.1",
            ),
            TranscriptComponent(
                code="MAT0004", status=TranscriptStatus.CANC, semester="2024.2"
            ),
            TranscriptComponent(
                code="MAT0004",
                status=TranscriptStatus.APR,
                grade=Grade.SS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0005",
                status=TranscriptStatus.CUMP,
                grade=Grade.SS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0006",
                status=TranscriptStatus.DISP,
                grade=Grade.SS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0007",
                status=TranscriptStatus.MATR,
                grade=Grade.SS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0008",
                status=TranscriptStatus.TRANC,
                grade=Grade.SR,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0012",
                status=TranscriptStatus.ESP,
                grade=Grade.SS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0009", status=TranscriptStatus.APR, grade=Grade.SS
            ),
            TranscriptComponent(
                code="MAT0010", status=TranscriptStatus.APR, semester="2024.2"
            ),
            TranscriptComponent(
                code="MAT0011",
                status=TranscriptStatus.REP,
                grade=Grade.MI,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0011",
                status=TranscriptStatus.APR,
                grade=Grade.MS,
                semester="2024.2",
            ),
            TranscriptComponent(
                code="MAT0011",
                status=TranscriptStatus.REP,
                grade=Grade.MI,
                semester="2024.2",
            ),
        )
    )

    assert result == [
        ClassroomGrade(subject_code="MAT0001", semester="2024.1", grade=Grade.MI),
        ClassroomGrade(subject_code="MAT0001", semester="2024.2", grade=Grade.MS),
        ClassroomGrade(subject_code="MAT0002", semester="2024.1", grade=Grade.SR),
        ClassroomGrade(subject_code="MAT0003", semester="2024.1", grade=Grade.II),
        ClassroomGrade(subject_code="MAT0004", semester="2024.2", grade=Grade.SS),
    ]
