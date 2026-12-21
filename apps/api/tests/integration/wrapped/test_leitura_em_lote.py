from uuid import UUID

from sqlalchemy import update

from api.db.models import Classroom, ClassroomParticipant


def test_wrapped_nao_busca_posts(logado, conta):
    assert logado.get("/me/wrapped").status_code == 200

    conta.classrooms.list_classroom_posts.assert_not_awaited()


def test_com_tudo_no_cache_nao_vai_ao_sigaa(logado, conta):
    primeira = logado.get("/me/wrapped").json()
    assert [p["name"] for p in primeira["professors"]] == ["DOCENTE"]
    conta.reset()

    assert logado.get("/me/wrapped").json() == primeira
    conta.classrooms.list_classroom_members.assert_not_awaited()
    conta.classrooms.get_classroom_frequency.assert_not_awaited()


def test_so_a_turma_fora_do_cache_vai_ao_sigaa(logado, conta, database, id_da_turma):
    primeira = logado.get("/me/wrapped").json()
    conta.reset()
    turma = UUID(id_da_turma("HASH-PASSADA"))
    with database() as session:
        session.execute(
            update(Classroom)
            .where(Classroom.id == turma)
            .values(members_synced_at=None)
        )
        session.execute(
            update(ClassroomParticipant)
            .where(ClassroomParticipant.classroom_id == turma)
            .values(frequency_synced_at=None)
        )
        session.commit()

    assert logado.get("/me/wrapped").json() == primeira
    membros = conta.classrooms.list_classroom_members.await_args_list
    frequencias = conta.classrooms.get_classroom_frequency.await_args_list
    assert [call.args for call in membros] == [("HASH-PASSADA",)]
    assert [call.args for call in frequencias] == [("HASH-PASSADA",)]


def test_only_if_cached_com_turma_fora_do_cache_retorna_504(logado, conta):
    logado.get("/classrooms?semester=all")
    conta.reset()

    resposta = logado.get("/me/wrapped", headers={"Cache-Control": "only-if-cached"})

    assert resposta.status_code == 504
    conta.classrooms.list_classroom_members.assert_not_awaited()


def test_revalidacao_busca_lista_de_turmas_uma_unica_vez(logado, conta):
    assert logado.get("/me/wrapped").status_code == 200
    conta.reset()

    assert (
        logado.get("/me/wrapped", headers={"Cache-Control": "no-cache"}).status_code
        == 200
    )
    assert conta.classrooms.list_classrooms.await_count == 1
