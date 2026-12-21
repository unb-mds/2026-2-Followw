from datetime import date
from uuid import uuid4

from sigaa_client import (
    AuthenticationFailed,
    ClassroomPost,
    DashboardPost,
    MaterialKind,
    PostType,
    SigaaError,
)


def test_calendario_serve_cache_frio_e_carrega_avaliacoes_em_segundo_plano(
    posts_client, posts_sigaa, fila
):
    posts_sigaa.classrooms.list_classroom_posts.return_value = [
        ClassroomPost(
            id="assessment:1",
            type=PostType.ASSESSMENT,
            title="Prova",
            content="Conteúdo extenso",
            starts_on=date(2026, 9, 21),
        )
    ]
    posts_sigaa.classrooms.list_dashboard_posts.return_value = []
    classroom_id = posts_client.get("/classrooms").json()[0]["id"]
    fila.jobs.clear()
    params = {"classroom_id": [classroom_id, str(uuid4())]}

    first = posts_client.get("/posts/calendar", params=params)

    assert first.status_code == 200
    assert first.headers["cache-control"] == "no-store"
    assert first.json() == {"items": {}, "updating": True}
    assert [job.steps[0].task for job in fila.jobs] == ["sync_calendar_posts"]

    second = posts_client.get("/posts/calendar", params=params).json()
    assert second["items"] == {
        classroom_id: [
            {
                "id": "assessment:1",
                "type": "assessment",
                "material_kind": None,
                "title": "Prova",
                "starts_on": "2026-09-21",
                "ends_on": None,
            }
        ]
    }


def test_calendario_frio_com_tarefa_na_home_consulta_a_turma_uma_vez(
    posts_client, posts_sigaa
):
    task = ClassroomPost(
        id="material:" + "a" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Relatório",
    )
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [task]
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            classroom_sigaa_id=123,
            type=PostType.MATERIAL,
            title=task.title,
            ends_on=date(2026, 12, 2),
        )
    ]
    classroom_id = posts_client.get("/classrooms").json()[0]["id"]

    posts_client.get("/posts/calendar", params={"classroom_id": classroom_id})

    fetch.assert_awaited_once()
    second = posts_client.get(
        "/posts/calendar", params={"classroom_id": classroom_id}
    ).json()
    assert second["items"][classroom_id][0]["ends_on"] == "2026-12-02"


def test_calendario_atualiza_turma_pendente_mesmo_quando_a_home_falha(
    posts_client, posts_sigaa
):
    posts_sigaa.classrooms.list_dashboard_posts.side_effect = SigaaError("home fora")
    posts_sigaa.classrooms.list_classroom_posts.return_value = [
        ClassroomPost(
            id="assessment:1",
            type=PostType.ASSESSMENT,
            title="Prova P1",
            starts_on=date(2026, 9, 21),
        )
    ]
    classroom_id = posts_client.get("/classrooms").json()[0]["id"]

    posts_client.get("/posts/calendar", params={"classroom_id": classroom_id})

    second = posts_client.get(
        "/posts/calendar", params={"classroom_id": classroom_id}
    ).json()
    assert [item["title"] for item in second["items"][classroom_id]] == ["Prova P1"]
    assert second["updating"] is True


def test_calendario_nao_le_turmas_quando_a_home_falha_na_autenticacao(
    posts_client, posts_sigaa
):
    posts_sigaa.classrooms.list_dashboard_posts.side_effect = AuthenticationFailed()
    classroom_id = posts_client.get("/classrooms").json()[0]["id"]

    posts_client.get("/posts/calendar", params={"classroom_id": classroom_id})

    posts_sigaa.classrooms.list_classroom_posts.assert_not_awaited()


def test_calendario_atualiza_tarefa_da_home_apesar_de_outra_turma_em_falha(
    posts_client, posts_sigaa, id_da_turma
):
    original = posts_sigaa.classrooms.list_classrooms.return_value[0]
    posts_sigaa.classrooms.list_classrooms.return_value = [
        original,
        original.model_copy(update={"id": "BBB", "sigaa_id": 124, "number": "02"}),
    ]
    task = ClassroomPost(
        id="material:" + "a" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Relatório",
    )
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [task]
    posts_client.get("/classrooms/124/posts")

    async def ler(turma, *, allow_empty_panel):
        if turma == "AAA":
            raise SigaaError("turma indisponível")
        return [task]

    fetch.side_effect = ler
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            classroom_sigaa_id=sigaa_id,
            type=PostType.MATERIAL,
            title=task.title,
            ends_on=date(2026, 12, 2),
        )
        for sigaa_id in (123, 124)
    ]
    turma_a, turma_b = id_da_turma("AAA"), id_da_turma("BBB")
    params = {"classroom_id": [turma_a, turma_b]}

    first = posts_client.get("/posts/calendar", params=params).json()
    assert first["items"] == {turma_b: []}
    assert [
        call.kwargs["allow_empty_panel"]
        for call in fetch.await_args_list
        if call.args == ("AAA",)
    ] == [False, True]
    response = posts_client.get("/posts/calendar", params=params).json()
    assert response["items"][turma_b][0]["ends_on"] == "2026-12-02"


def test_calendario_deduplica_polling_e_reagenda_apenas_com_retry(
    posts_client, posts_sigaa, fila, redis
):
    posts_sigaa.classrooms.list_dashboard_posts.return_value = []
    classroom_id = posts_client.get("/classrooms").json()[0]["id"]
    params = {"classroom_id": classroom_id}
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.side_effect = SigaaError("fora do ar")

    assert posts_client.get("/posts/calendar", params=params).json()["updating"]
    assert fetch.await_count == 2

    fetch.side_effect = None
    # Polling comum continua deduplicado enquanto durar a janela do Redis.
    assert posts_client.get("/posts/calendar", params=params).json()["updating"]
    assert fetch.await_count == 2

    # Nova tentativa explícita ignora a deduplicação e sincroniza a turma pendente.
    assert posts_client.get(
        "/posts/calendar", params={**params, "retry": "true"}
    ).json()["updating"]
    assert fetch.await_count == 3
    assert (
        posts_client.get("/posts/calendar", params=params).json()["updating"] is False
    )


def test_openapi_documenta_o_contrato_do_calendario(api):
    route = api.get("/openapi.json").json()["paths"]["/posts/calendar"]["get"]
    params = {param["name"]: param for param in route["parameters"]}
    assert params["classroom_id"]["schema"]["maxItems"] == 50
    assert params["retry"]["schema"]["default"] is False
    assert "Cache-Control" not in params
    assert "classrooms.history:read" in route["description"]
    assert "updating" in route["description"]


def test_calendario_rejeita_mais_de_50_ids(posts_client, posts_sigaa):
    response = posts_client.get(
        "/posts/calendar", params={"classroom_id": [str(uuid4()) for _ in range(51)]}
    )

    assert response.status_code == 422
    posts_sigaa.classrooms.list_classroom_posts.assert_not_awaited()
