from datetime import UTC, date, datetime, timedelta

import pytest
from sigaa_client import ClassroomPost, DashboardPost, MaterialKind, PostType
from sqlalchemy import select

from api.db.models import Classroom as DBClassroom
from api.db.models import User

from .helpers import DETAIL_PATH, _post

AVISO = DashboardPost(
    type=PostType.NEWS,
    classroom_sigaa_id=123,
    title="Aviso",
    published_on=date(2026, 9, 24),
)
PROVA = ClassroomPost(
    id="assessment:1",
    type=PostType.ASSESSMENT,
    title="Avaliação A2",
    starts_on=date(2026, 10, 29),
)


def test_tarefa_nova_ou_adiada_na_home_atualiza_a_turma(
    posts_client, posts_sigaa, database
):
    client = posts_client
    fetch = posts_sigaa.classrooms.list_classroom_posts
    tarefa = ClassroomPost(
        id="material:" + "a" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Relatório do laboratório",
        starts_on=date(2026, 11, 30),
        ends_on=date(2026, 12, 2),
    )
    fetch.return_value = [tarefa]
    client.get("/classrooms/123/posts")
    home = DashboardPost(
        type=PostType.MATERIAL,
        classroom_sigaa_id=123,
        title="Relatório do laboratório",
        ends_on=date(2026, 12, 2),
    )
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [home]
    client.get("/posts")
    assert fetch.await_count == 1

    adiada = date(2026, 12, 5)
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        home.model_copy(update={"ends_on": adiada})
    ]
    fetch.return_value = [tarefa.model_copy(update={"ends_on": adiada})]
    _home_vencida(database)
    client.get("/posts")
    assert fetch.await_count == 2
    posts = client.get("/classrooms/123/posts").json()
    assert posts[0]["ends_on"] == "2026-12-05"

    with database() as session:
        classroom = session.scalar(select(DBClassroom))
        classroom.posts_synced_at = datetime.now(UTC) - timedelta(hours=25)
        session.commit()
    fetch.return_value = [
        tarefa.model_copy(update={"starts_on": None, "ends_on": None})
    ]
    client.get("/classrooms/123/posts")
    assert fetch.await_count == 3
    posts = client.get("/classrooms/123/posts").json()
    assert posts[0]["ends_on"] is None


def _duas_turmas(posts_sigaa):
    original = posts_sigaa.classrooms.list_classrooms.return_value[0]
    posts_sigaa.classrooms.list_classrooms.return_value = [
        original,
        original.model_copy(update={"id": "BBB", "sigaa_id": 124, "number": "02"}),
    ]


def _turmas_lidas(posts_sigaa):
    return [
        call.args[0]
        for call in posts_sigaa.classrooms.list_classroom_posts.await_args_list
    ]


def _home_vencida(database, idade=timedelta(minutes=61)):
    with database() as session:
        user = session.scalar(select(User))
        user.dashboard_synced_at = datetime.now(UTC) - idade
        session.commit()


@pytest.mark.parametrize(
    "home_title,home_id,task_id",
    [
        ("RELATÓRIO DO LABORATÓRIO", None, None),
        ("Entrega do relatório", "24484551", "24484551"),
        ("RELATÓRIO DO LABORATÓRIO", None, "24484551"),
        ("RELATÓRIO DO LABORATÓRIO", "24484551", None),
    ],
)
def test_prazo_da_home_completa_tarefa_sem_prazo_e_evita_nova_leitura(
    posts_client, posts_sigaa, database, home_title, home_id, task_id
):
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [
        ClassroomPost(
            id="material:" + "a" * 64,
            type=PostType.MATERIAL,
            material_kind=MaterialKind.ACTION,
            title="Relatório do laboratório",
            sigaa_id=task_id,
        )
    ]
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            type=PostType.MATERIAL,
            classroom_sigaa_id=123,
            title=home_title,
            sigaa_id=home_id,
            ends_on=date(2026, 12, 2),
        )
    ]

    posts_client.get("/posts")
    assert (
        posts_client.get("/classrooms/123/posts").json()[0]["ends_on"] == "2026-12-02"
    )

    _home_vencida(database)
    posts_client.get("/posts")
    assert fetch.await_count == 1

    _home_vencida(database)
    home = posts_sigaa.classrooms.list_dashboard_posts.return_value[0]
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        home.model_copy(update={"ends_on": date(2026, 12, 5)})
    ]
    posts_client.get("/posts")
    assert (
        posts_client.get("/classrooms/123/posts").json()[0]["ends_on"] == "2026-12-05"
    )


def test_releitura_da_turma_preserva_prazo_da_home_e_limpa_prazo_do_topico(
    posts_client, posts_sigaa
):
    sem_periodo = ClassroomPost(
        id="material:" + "a" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Relatório",
        content="Envie um PDF",
    )
    com_periodo = ClassroomPost(
        id="material:" + "b" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Projeto",
        starts_on=date(2026, 11, 30),
        ends_on=date(2026, 12, 2),
    )
    so_prazo_final = ClassroomPost(
        id="material:" + "c" * 64,
        type=PostType.MATERIAL,
        material_kind=MaterialKind.ACTION,
        title="Lista",
        content="finaliza em 02/12/2026",
        ends_on=date(2026, 12, 2),
    )
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [sem_periodo, com_periodo, so_prazo_final]
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            type=PostType.MATERIAL,
            classroom_sigaa_id=123,
            title=sem_periodo.title,
            ends_on=date(2026, 12, 2),
        )
    ]
    posts_client.get("/posts")

    def revalidar():
        return {
            post["id"]: post["ends_on"]
            for post in posts_client.get(
                "/classrooms/123/posts", headers={"Cache-Control": "no-cache"}
            ).json()
        }

    assert revalidar() == {
        sem_periodo.id: "2026-12-02",
        com_periodo.id: "2026-12-02",
        so_prazo_final.id: "2026-12-02",
    }

    # Quando a data some do tópico, limpa o que veio do tópico e mantém o que veio só da home.
    fetch.return_value = [
        sem_periodo,
        ClassroomPost(
            id=com_periodo.id,
            type=PostType.MATERIAL,
            material_kind=MaterialKind.ACTION,
            title=com_periodo.title,
        ),
        ClassroomPost(
            id=so_prazo_final.id,
            type=PostType.MATERIAL,
            material_kind=MaterialKind.ACTION,
            title=so_prazo_final.title,
            content="Envie um PDF",
        ),
    ]
    assert revalidar() == {
        sem_periodo.id: "2026-12-02",
        com_periodo.id: None,
        so_prazo_final.id: None,
    }


def test_home_com_tarefas_homonimas_nao_reutiliza_um_unico_prazo_sem_id(
    posts_client, posts_sigaa
):
    deadline = date(2026, 12, 2)
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [
        ClassroomPost(
            id="material:" + "a" * 64,
            type=PostType.MATERIAL,
            material_kind=MaterialKind.ACTION,
            title="Relatório",
            ends_on=deadline,
        )
    ]
    posts_client.get("/classrooms/123/posts")
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            type=PostType.MATERIAL,
            classroom_sigaa_id=123,
            title="Relatório",
            sigaa_id=task_id,
            ends_on=deadline,
        )
        for task_id in ("1", "2")
    ]

    posts_client.get("/posts")

    assert fetch.await_count == 2


def test_prazo_pareado_por_id_nao_e_reutilizado_pelo_titulo(posts_client, posts_sigaa):
    tarefas = [
        ClassroomPost(
            id="material:" + letra * 64,
            type=PostType.MATERIAL,
            material_kind=MaterialKind.ACTION,
            title=titulo,
            sigaa_id=sigaa_id,
        )
        for letra, titulo, sigaa_id in (
            ("a", "Título anterior", "42"),
            ("b", "Título atual", None),
        )
    ]
    posts_sigaa.classrooms.list_classroom_posts.return_value = tarefas
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        DashboardPost(
            type=PostType.MATERIAL,
            classroom_sigaa_id=123,
            title="Título atual",
            sigaa_id="42",
            ends_on=date(2026, 12, 2),
        )
    ]

    posts_client.get("/posts")

    prazos = {
        post["id"]: post["ends_on"]
        for post in posts_client.get("/classrooms/123/posts").json()
    }
    assert prazos == {tarefas[0].id: "2026-12-02", tarefas[1].id: None}


def test_home_rele_so_a_turma_com_novidade(posts_client, posts_sigaa, fila):
    client = posts_client
    _duas_turmas(posts_sigaa)
    client.get("/classrooms/123/posts")
    client.get("/classrooms/124/posts")
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        AVISO,
        AVISO.model_copy(update={"classroom_sigaa_id": 124, "title": "Novo aviso"}),
    ]
    posts_sigaa.classrooms.list_classroom_posts.reset_mock()
    response = client.get("/posts")
    assert response.json()["updating"] is True
    assert [step.task for step in fila.jobs[-1].steps] == ["sync_dashboard_posts"]
    assert _turmas_lidas(posts_sigaa) == ["BBB"]


def test_home_sem_novidade_nao_rele_turmas_e_vale_uma_hora(
    posts_client, posts_sigaa, database, fila
):
    client = posts_client
    client.get("/classrooms/123/posts")
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [AVISO]
    posts_sigaa.classrooms.list_classroom_posts.reset_mock()
    client.get("/posts")
    posts_sigaa.classrooms.list_dashboard_posts.assert_awaited_once()
    assert _turmas_lidas(posts_sigaa) == []

    fila.jobs.clear()
    assert client.get("/posts").json()["updating"] is False
    assert fila.jobs == []

    _home_vencida(database)
    assert client.get("/posts").json()["updating"] is True
    assert posts_sigaa.classrooms.list_dashboard_posts.await_count == 2


def test_avaliacao_adiada_na_home_atualiza_a_turma(posts_client, posts_sigaa, database):
    client = posts_client
    fetch = posts_sigaa.classrooms.list_classroom_posts
    fetch.return_value = [PROVA]
    client.get("/classrooms/123/posts")
    home = DashboardPost(
        type=PostType.ASSESSMENT,
        classroom_sigaa_id=123,
        title="Avaliação A2",
        starts_on=date(2026, 10, 29),
    )
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [home]
    client.get("/posts")
    assert fetch.await_count == 1

    adiada = date(2026, 11, 5)
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        home.model_copy(update={"starts_on": adiada})
    ]
    fetch.return_value = [PROVA.model_copy(update={"starts_on": adiada})]
    _home_vencida(database)
    client.get("/posts")
    assert fetch.await_count == 2
    posts = client.get("/classrooms/123/posts").json()
    assert posts[0]["starts_on"] == "2026-11-05"


def test_home_ignora_itens_de_turma_desconhecida(posts_client, posts_sigaa):
    client = posts_client
    client.get("/classrooms/123/posts")
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        AVISO,
        AVISO.model_copy(update={"classroom_sigaa_id": 999, "title": "Outra"}),
        AVISO.model_copy(update={"classroom_sigaa_id": None, "title": "Sem turma"}),
    ]
    posts_sigaa.classrooms.list_classroom_posts.reset_mock()
    client.get("/posts")
    posts_sigaa.classrooms.list_dashboard_posts.assert_awaited_once()
    assert _turmas_lidas(posts_sigaa) == []


def test_lista_sem_cache_na_turma_e_lida_pela_home(posts_client, posts_sigaa):
    client = posts_client
    client.get("/classrooms")
    posts_sigaa.classrooms.list_classroom_posts.return_value = [
        _post(id=1, title="Aviso", published_on=date(2026, 9, 24))
    ]
    client.get("/posts")
    assert _turmas_lidas(posts_sigaa) == ["AAA"]
    assert [item["post"]["id"] for item in client.get("/posts").json()["items"]] == [
        "news:1"
    ]


def test_noticia_editada_atualiza_titulo_e_rebusca_conteudo_uma_vez(
    posts_client, posts_sigaa, database
):
    client = posts_client
    lista = posts_sigaa.classrooms.list_classroom_posts
    detalhe = posts_sigaa.classrooms.get_classroom_news
    client.get("/classrooms/123/posts")
    client.get(DETAIL_PATH)
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [AVISO]
    client.get("/posts")
    assert lista.await_count == 1

    corrigido = "Aviso corrigido"
    posts_sigaa.classrooms.list_dashboard_posts.return_value = [
        AVISO.model_copy(update={"title": corrigido})
    ]
    lista.return_value = [_post(id=1, title=corrigido, published_on=date(2026, 9, 24))]
    detalhe.return_value = detalhe.return_value.model_copy(
        update={"title": corrigido, "content": "Texto corrigido"}
    )
    for _ in range(2):
        _home_vencida(database)
        client.get("/posts")
    assert lista.await_count == 2

    assert client.get("/classrooms/123/posts").json()[0]["title"] == corrigido
    atualizado = client.get(DETAIL_PATH).json()
    assert atualizado["content"] == "Texto corrigido"
    assert detalhe.await_count == 2
