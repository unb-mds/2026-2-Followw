import pytest
from sigaa_client import AuthenticationFailed, Credentials
from sqlalchemy import select

from api.db.models import (
    Badge,
    Classroom,
    ClassroomParticipant,
    ClassroomPosts,
    Curriculum,
    Lesson,
    LessonAttendance,
    TranscriptApproval,
    User,
    UserBadge,
    UserCompletedSubject,
    UserDataDeletion,
)

from .helpers import expired_cookies


def test_apaga_dados_privados_e_preserva_cadastro_compartilhado(
    client, conta, database, stub_sigaa
):
    response = client.delete("/me/data")
    assert response.status_code == 204
    assert response.headers["cache-control"] == "no-store"
    with database() as session:
        user = session.get(User, conta.user)
        assert (
            user.name,
            user.registration,
            user.old_registration,
            user.photo,
            user.email,
            user.course_id,
        ) == (
            "Estudante",
            "251000000",
            "241000000",
            "https://foto.test/eu.png",
            "eu@example.test",
            conta.course,
        )
        for field in (
            "bio",
            "curriculum_id",
            "entry_semester",
            "integralization",
            "workload",
            "ira",
            "mp",
            "level",
            "status",
            "registered_at",
            "profile_synced_at",
            "classrooms_synced_at",
            "grades_synced_at",
            "dashboard_synced_at",
            "transcript_synced_at",
        ):
            assert getattr(user, field) is None, field
        # NULL do SQL, não `null` do JSON: o ORM leria os dois como None.
        assert session.scalar(
            select(User.id).where(User.id == user.id, User.workload.is_(None))
        )
        assert user.settings == {}
        assert session.get(UserDataDeletion, user.id) is not None
        assert (
            session.scalar(
                select(TranscriptApproval).where(TranscriptApproval.user_id == user.id)
            )
            is None
        )
        shared = session.get(ClassroomParticipant, conta.shared)
        assert shared.member and shared.user_id == user.id
        assert (
            shared.grade,
            shared.front_end_id,
            shared.frequency_synced_at,
            shared.frequency_status,
        ) == (None,) * 4
        assert not shared.current
        assert session.get(ClassroomParticipant, conta.own) is None
        assert (
            session.scalar(
                select(LessonAttendance).where(
                    LessonAttendance.classroom_participant_id == shared.id
                )
            )
            is None
        )
        assert (
            session.scalar(
                select(UserCompletedSubject).where(
                    UserCompletedSubject.user_id == user.id
                )
            )
            is None
        )
        assert (
            session.scalar(select(UserBadge).where(UserBadge.user_id == user.id))
            is None
        )
    stub_sigaa.authenticate.assert_awaited_once()
    stub_sigaa.profile.get_profile.assert_not_called()


def test_preserva_dados_dos_colegas_e_conteudo_coletivo(client, conta, database):
    assert client.delete("/me/data").status_code == 204
    with database() as session:
        assert session.get(User, conta.peer).ira == 3
        assert session.get(ClassroomParticipant, conta.colleague).front_end_id == "CCC"
        assert session.scalar(
            select(LessonAttendance).where(
                LessonAttendance.classroom_participant_id == conta.colleague
            )
        )
        assert session.scalar(
            select(UserCompletedSubject).where(
                UserCompletedSubject.user_id == conta.peer
            )
        )
        assert session.scalar(select(UserBadge).where(UserBadge.user_id == conta.peer))
        assert session.get(Badge, conta.badge)
        assert all(session.get(Classroom, id) for id in conta.classrooms)
        assert session.get(ClassroomPosts, conta.post)
        assert session.get(Lesson, conta.lesson)
        assert session.get(Curriculum, conta.matrix)


def test_exclusao_encerra_as_sessoes_no_sigaa_e_apaga_os_cookies(
    client, conta, cookies, sigaa, stub_sigaa, ler_cookies
):
    sigaa.valid_tokens.add("app14~VIVO")
    client.cookies.update(
        cookies(
            access="app14~VIVO",
            refresh=Credentials(registration="251000000", password="senha123"),
        )
    )
    response = client.delete("/me/data")
    assert response.status_code == 204
    # A do login que conferiu a senha e a guardada nos cookies.
    stub_sigaa.logout.assert_awaited_once()
    assert sigaa.logouts == 1
    assert expired_cookies(ler_cookies(response)) == {"access_token", "refresh_token"}


def test_senha_recusada_pelo_sigaa_nao_exclui_os_dados(
    client, conta, database, stub_sigaa, ler_cookies
):
    stub_sigaa.authenticate.side_effect = AuthenticationFailed("senha trocada")
    response = client.delete("/me/data")
    assert response.status_code == 401
    assert "refresh_token" in expired_cookies(ler_cookies(response))
    with database() as session:
        assert session.get(User, conta.user).ira == 4
        assert session.get(UserDataDeletion, conta.user) is None


def test_repetir_a_exclusao_e_seguro(client, conta, cookies):
    jar = cookies(refresh=Credentials(registration="251000000", password="senha123"))
    for _ in range(2):
        client.cookies.update(jar)
        assert client.delete("/me/data").status_code == 204


def test_novo_login_depois_da_exclusao_volta_a_coletar_os_dados(
    client, conta, stub_sigaa
):
    assert client.delete("/me/data").status_code == 204
    body = {"registration": "251000000", "password": "senha123"}
    assert client.post("/auth/sigaa", json=body).status_code == 200
    assert client.get("/me").json()["ira"] == 3.5


def test_conta_sem_dados_pode_excluir_sem_sincronizar(client, cookies, stub_sigaa):
    client.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    assert client.delete("/me/data").status_code == 204
    stub_sigaa.profile.get_profile.assert_not_called()


def test_sem_login_e_bearer_nao_podem_excluir(api, cookies, subtests):
    for jar, headers in (
        ({}, {}),
        ({"refresh_token": "adulterado"}, {}),
        (
            cookies(refresh=Credentials(registration="251000000", password="senha123")),
            {"Authorization": "Bearer qualquer"},
        ),
    ):
        with subtests.test(headers=headers):
            api.cookies.clear()
            api.cookies.update(jar)
            response = api.delete("/me/data", headers=headers)
            assert response.status_code == 401
            assert response.json() == {"detail": "Not authenticated"}
            assert "pragma" not in response.headers


def test_nao_aceita_outra_matricula_como_alvo(client, conta, database):
    assert client.delete("/me/data?registration=251000001").status_code == 204
    with database() as session:
        assert session.get(User, conta.peer).ira == 3
        assert session.get(User, conta.user).ira is None


def test_falha_na_exclusao_reverte_todas_as_alteracoes(
    client, conta, database, monkeypatch
):
    from api.db.models import OAuthClient
    from api.modules.me import deletion

    original = deletion.delete

    def fail_at_applications(model):
        if model is OAuthClient:
            raise RuntimeError("Falha durante a exclusão")
        return original(model)

    monkeypatch.setattr(deletion, "delete", fail_at_applications)
    with pytest.raises(RuntimeError, match="Falha durante"):
        client.request(
            "DELETE", "/me/data", json={"reason": "other", "comment": "Teste"}
        )
    with database() as session:
        assert session.get(User, conta.user).ira == 4
        assert session.get(UserDataDeletion, conta.user) is None
        assert session.get(ClassroomParticipant, conta.own) is not None
        assert session.get(ClassroomParticipant, conta.shared).front_end_id == "AAA"
        assert session.scalar(
            select(LessonAttendance).where(
                LessonAttendance.classroom_participant_id == conta.shared
            )
        )


def test_salva_motivo_e_comentario_na_exclusao(client, conta, database):
    response = client.request(
        "DELETE", "/me/data", json={"reason": "privacy", "comment": " Por privacidade "}
    )
    assert response.status_code == 204
    with database() as session:
        feedback = session.get(UserDataDeletion, conta.user)
        assert feedback.reason == "privacy"
        assert feedback.comment == "Por privacidade"


def test_nova_exclusao_substitui_motivo_e_comentario(client, conta, database, cookies):
    for reason, comment in (("privacy", "Primeira"), ("graduated", "Segunda")):
        client.cookies.update(
            cookies(refresh=Credentials(registration="251000000", password="senha123"))
        )
        response = client.request(
            "DELETE", "/me/data", json={"reason": reason, "comment": comment}
        )
        assert response.status_code == 204
        with database() as session:
            feedback = session.get(UserDataDeletion, conta.user)
            assert (feedback.reason, feedback.comment) == (reason, comment)


def test_aceita_comentario_com_500_caracteres(client, conta, database):
    comment = "á" * 500
    response = client.request("DELETE", "/me/data", json={"comment": comment})
    assert response.status_code == 204
    with database() as session:
        assert session.get(UserDataDeletion, conta.user).comment == comment


def test_rejeita_respostas_invalidas(api, cookies, subtests):
    api.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    for body in (
        {"reason": "invalid"},
        {"comment": "a" * 501},
        {"comment": "a\x00b"},
        {"comment": "a\x1bb"},
    ):
        with subtests.test(body=body):
            assert api.request("DELETE", "/me/data", json=body).status_code == 422


def test_comentario_sem_motivo_e_nova_exclusao_sem_resposta(
    client, conta, database, cookies
):
    comment = """Não uso mais: '); DROP TABLE users; --\n<script>alert(1)</script>"""
    assert (
        client.request(
            "DELETE", "/me/data", json={"reason": None, "comment": comment}
        ).status_code
        == 204
    )
    with database() as session:
        deletion = session.get(UserDataDeletion, conta.user)
        assert deletion.reason is None
        assert deletion.comment == comment

    client.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    assert client.delete("/me/data").status_code == 204
    with database() as session:
        deletion = session.get(UserDataDeletion, conta.user)
        assert deletion.reason is None
        assert deletion.comment is None


@pytest.mark.parametrize("reason", ["other", "left_unb"])
def test_comentario_em_branco_fica_nulo(client, conta, database, reason):
    assert (
        client.request(
            "DELETE", "/me/data", json={"reason": reason, "comment": "  "}
        ).status_code
        == 204
    )
    with database() as session:
        deletion = session.get(UserDataDeletion, conta.user)
        assert deletion.reason == reason
        assert deletion.comment is None
