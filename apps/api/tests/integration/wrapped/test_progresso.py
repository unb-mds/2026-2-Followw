from datetime import date

from sigaa_client import ClassroomFrequency, GradesUnavailable
from sqlalchemy.exc import IntegrityError

from api.db.models import User
from api.modules.classrooms.service import sync_grades
from api.modules.me.transcript_sync import sync_transcript
from api.modules.wrapped.warmup import sync_wrapped
from api.sync.engine import Step

from .helpers import ANTIGA, ATUAL, CREDENCIAIS, LOGIN, PASSADA


def test_processamento_sem_notas_interrompe_progresso_ate_expirar_pausa(
    logado, conta, monkeypatch
):
    notas = conta.classrooms.list_grades
    notas.side_effect = GradesUnavailable()
    path = "/me/wrapped/progress"
    assert logado.get(path).json()["grades_synced"] is False
    assert logado.get(path).status_code == 409
    notas.assert_awaited_once()
    assert logado.get("/me/subjects").status_code == 409
    assert logado.get("/me/wrapped").status_code == 409
    monkeypatch.setattr(
        "api.modules.wrapped.missing_members.monotonic", lambda: float("inf")
    )
    notas.side_effect = None
    assert logado.get(path).status_code == 200
    assert logado.get(path).json()["grades_synced"] is True


def test_pausa_de_notas_no_redis_e_por_matricula(logado, conta, redis):
    from api.modules.wrapped import missing_members

    path = "/me/wrapped/progress"
    logado.portal.call(missing_members.pause_grades, "outra")
    conta.classrooms.list_grades.side_effect = GradesUnavailable()
    assert logado.get(path).status_code == 200
    missing_members._local.clear()
    assert logado.get(path).status_code == 409
    chaves = list(redis.dados.scan_iter())
    assert chaves
    assert all(CREDENCIAIS.registration not in key for key in chaves)


def test_wrapped_sem_andamento_e_sem_chamada_nao_inventa_presencas(logado, conta):
    frequencia = conta.classrooms.get_classroom_frequency
    frequencia.return_value = ClassroomFrequency(progress=None)
    assert logado.get("/me/wrapped/progress").status_code == 200
    assert logado.get("/me/wrapped/progress").json()["synced"] == 2
    resposta = logado.get("/me/wrapped", headers={"Cache-Control": "only-if-cached"})
    assert resposta.status_code == 200
    assert resposta.json()["attendance"] is None
    assert frequencia.await_count == 2


def test_progresso_conta_as_turmas_do_ano_ja_no_cache(logado, conta, eventos):
    # Os jobs agendados pela primeira consulta rodam antes da segunda.
    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 0,
        "total": 2,
        "grades_synced": False,
    }
    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 2,
        "total": 2,
        "grades_synced": True,
    }

    antes, depois = eventos("request.completed", route="/me/wrapped/progress")
    assert antes["wrapped_total"] == depois["wrapped_total"] == 2
    assert antes["wrapped_synced"] == 0
    assert antes["wrapped_grades_synced"] is False
    assert antes["wrapped_pending_frequency"] == antes["wrapped_pending_members"] == 2
    assert depois["wrapped_synced"] == 2
    assert depois["wrapped_grades_synced"] is True
    assert depois["wrapped_pending_frequency"] == depois["wrapped_pending_members"] == 0


def test_progresso_agenda_um_passo_por_turma_que_falta_e_as_mencoes(
    logado, conta, fila, id_da_turma
):
    logado.get("/me/wrapped/progress")

    assert {job.classroom_id: job.steps for job in fila.jobs if job.attempt == 1} == {
        None: (Step.of(sync_grades), Step.of(sync_transcript)),
        id_da_turma("HASH-ATUAL"): (Step.of(sync_wrapped),),
        id_da_turma("HASH-PASSADA"): (Step.of(sync_wrapped),),
    }
    lidas = conta.classrooms.get_classroom_frequency.await_args_list
    assert sorted(call.args for call in lidas) == [("HASH-ATUAL",), ("HASH-PASSADA",)]
    conta.classrooms.list_grades.assert_awaited_once()


def test_progresso_ignora_turmas_de_outro_ano_e_verao(logado, conta):
    verao = PASSADA.model_copy(update={"id": "HASH-VERAO", "semester": "2026.4"})
    conta.classrooms.list_classrooms.return_value = [ATUAL, PASSADA, ANTIGA, verao]

    assert logado.get("/me/wrapped/progress").json()["total"] == 2
    conta.classrooms.list_classroom_members.reset_mock()
    logado.get("/me/wrapped/progress")

    assert all(
        call.args not in {("HASH-ANTIGA",), ("HASH-VERAO",)}
        for call in conta.classrooms.list_classroom_members.await_args_list
    )


def test_turma_sincronizada_nao_e_buscada_de_novo(logado, conta, fila):
    logado.get("/me/wrapped/progress")
    fila.jobs.clear()
    conta.reset()

    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 2,
        "total": 2,
        "grades_synced": True,
    }
    assert fila.jobs == []
    conta.classrooms.list_classroom_members.assert_not_awaited()
    conta.classrooms.list_classroom_posts.assert_not_awaited()
    conta.classrooms.list_grades.assert_not_awaited()


def test_login_preaquece_as_turmas_do_ano(client, conta):
    assert client.post("/auth/sigaa", json=LOGIN).status_code == 200

    assert client.get("/me/wrapped/progress").json() == {
        "synced": 2,
        "total": 2,
        "grades_synced": True,
    }
    lidas = conta.classrooms.get_classroom_frequency.await_args_list
    assert sorted(call.args for call in lidas) == [("HASH-ATUAL",), ("HASH-PASSADA",)]
    conta.classrooms.list_classroom_posts.assert_not_awaited()


def test_progresso_mantem_ano_2026_independente_da_data(logado, conta, hoje):
    hoje(date(2027, 2, 10))

    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 0,
        "total": 2,
        "grades_synced": False,
    }


def test_progresso_sem_sessao_retorna_401(client):
    assert client.get("/me/wrapped/progress").status_code == 401


def test_progresso_preaquece_perfil_de_usuario_sem_profile_synced_at(
    logado, conta, database
):
    with database.begin() as session:
        session.add(User(registration=CREDENCIAIS.registration, name="SOMBRA"))

    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 0,
        "total": 2,
        "grades_synced": False,
    }
    assert logado.get("/me/wrapped/progress").json() == {
        "synced": 2,
        "total": 2,
        "grades_synced": True,
    }
    resposta = logado.get("/me/wrapped", headers={"Cache-Control": "only-if-cached"})
    assert resposta.status_code == 200


def test_sync_wrapped_continua_frequencia_se_participantes_falhar_com_integrity_error(
    logado, conta, database, monkeypatch, eventos
):
    from api.modules.classrooms.repository import ClassroomRepository

    async def falhar(*args, **kwargs):
        raise IntegrityError("INSERT", {}, Exception("concorrente"))

    monkeypatch.setattr(ClassroomRepository, "save_members", falhar)

    logado.get("/me/wrapped/progress")
    logado.get("/me/wrapped/progress")
    ultimo = eventos("request.completed", route="/me/wrapped/progress")[-1]
    assert ultimo["wrapped_pending_frequency"] == 0
    assert ultimo["wrapped_pending_members"] == 2

    lidas = conta.classrooms.get_classroom_frequency.await_args_list
    assert sorted(call.args for call in lidas) == [("HASH-ATUAL",), ("HASH-PASSADA",)]
