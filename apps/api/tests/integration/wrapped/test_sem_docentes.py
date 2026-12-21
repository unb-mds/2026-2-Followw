import pytest
from sigaa_client import ClassroomMembersWithoutFaculty, ClassroomRole, SigaaParseError

from .helpers import ANTIGA, PASSADA, participantes


@pytest.mark.parametrize(
    ("total", "faltam", "libera"),
    [(8, 1, True), (4, 1, False), (5, 2, False), (9, 2, True)],
)
def test_exige_menos_de_um_quarto_sem_docentes(
    logado, conta, total, faltam, libera, eventos
):
    turmas = [
        PASSADA.model_copy(update={"id": f"HASH-{i}", "number": f"{i:02}"})
        for i in range(total)
    ]
    sem_docentes = {t.id for t in turmas[:faltam]}
    conta.classrooms.list_classrooms.return_value = [*turmas, ANTIGA]

    def listar(codigo, *, allow_missing_faculty):
        if codigo in sem_docentes and not allow_missing_faculty:
            raise SigaaParseError("Sem docentes")
        membros = participantes(codigo)
        if codigo in sem_docentes:
            return ClassroomMembersWithoutFaculty(
                m for m in membros if m.role == ClassroomRole.ALUNO
            )
        return membros

    conta.classrooms.list_classroom_members.side_effect = listar
    progress = "/me/wrapped/progress"
    logado.get(progress)
    assert logado.get(progress).json()["synced"] == (
        total if libera else total - faltam
    )
    result = eventos("request.completed", route=progress)[-1]
    assert result["wrapped_missing_faculty"] == faltam
    assert result["wrapped_total"] == total
    assert logado.get(
        "/me/wrapped", headers={"Cache-Control": "only-if-cached"}
    ).status_code == (200 if libera else 504)
    if not libera:
        sem_docentes.clear()
        logado.get(progress)
        assert logado.get(progress).json()["synced"] == total
        assert logado.get("/me/wrapped").status_code == 200


def test_abertura_direta_conta_turma_sincronizada_sem_docente(logado, conta):
    conta.classrooms.list_classrooms.return_value = [PASSADA]
    conta.classrooms.list_classroom_members.side_effect = None
    conta.classrooms.list_classroom_members.return_value = [
        m for m in participantes(PASSADA.id) if m.role == ClassroomRole.ALUNO
    ]
    response = logado.get("/me/wrapped")
    assert response.status_code == 504
    assert "docentes" in response.json()["detail"]
