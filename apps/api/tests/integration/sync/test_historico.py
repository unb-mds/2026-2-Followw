from httpx import ConnectError
from sigaa_client import Transcript

HISTORICO = Transcript(curriculum_code="100/1", valid_from="2020.1", components=())


def test_falha_do_pdf_repete_apenas_o_passo_do_historico(logado, stub_sigaa, fila):
    read = stub_sigaa.documents.get_transcript
    read.side_effect = [ConnectError("Falha ao baixar histórico."), HISTORICO]

    assert logado.post("/auth/sigaa/refresh").status_code == 204

    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
        ("sync_transcript",),
    ]
    assert read.await_count == 2
    stub_sigaa.classrooms.list_grades.assert_awaited_once()


def test_falha_nas_mencoes_nao_atrasa_primeiro_historico(logado, stub_sigaa, fila):
    grades = stub_sigaa.classrooms.list_grades
    grades.side_effect = [ConnectError("Falha ao consultar menções."), []]
    read = stub_sigaa.documents.get_transcript
    read.side_effect = None
    read.return_value = HISTORICO

    assert logado.post("/auth/sigaa/refresh").status_code == 204

    assert [tuple(step.task for step in job.steps) for job in fila.jobs] == [
        ("sync_account", "sync_transcript"),
        ("sync_account",),
    ]
    read.assert_awaited_once_with("251000000")
    assert grades.await_count == 2
