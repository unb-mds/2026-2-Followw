from api.db.models import Badge, UserBadge
from api.modules.wrapped.summary import Persona


def cadastrar(database, *keys):
    with database.begin() as session:
        session.add_all(
            Badge(
                key=key,
                name=f"Emblema {key}",
                description=f"Descrição {key}",
                image_path=f"badges/{key}.svg",
                icon_path=f"badges/{key}-icon.svg",
            )
            for key in keys
        )


def test_wrapped_traz_os_emblemas_das_personas_desbloqueadas(logado, conta, database):
    cadastrar(database, *Persona)

    body = logado.get("/me/wrapped").json()

    assert [badge["key"] for badge in body["badges"]] == body["unlocked_personas"]
    assert body["badges"][0] == {
        "key": body["persona"],
        "name": f"Emblema {body['persona']}",
        "description": f"Descrição {body['persona']}",
        "imageUrl": f"https://cdn.followw.app/badges/{body['persona']}.svg",
        "iconUrl": f"https://cdn.followw.app/badges/{body['persona']}-icon.svg",
        "color": None,
    }
    assert body["badge_claimed"] is False
    assert body["claimed_badge"] is None


def test_persona_sem_emblema_no_catalogo_nao_aparece(logado, conta, database):
    desbloqueadas = logado.get("/me/wrapped").json()["unlocked_personas"]
    cadastrar(database, *(key for key in Persona if key not in desbloqueadas))

    assert logado.get("/me/wrapped").json()["badges"] == []


def test_resgate_vai_para_o_perfil_e_nao_pode_ser_trocado(logado, conta, database):
    cadastrar(database, *Persona)
    escolhido = logado.get("/me/wrapped").json()["persona"]

    response = logado.post("/me/wrapped/badge", json={"badge": escolhido})

    assert response.status_code == 201
    assert response.json()["key"] == escolhido
    assert logado.get("/me/profile").json()["badges"] == [response.json()]
    wrapped = logado.get("/me/wrapped").json()
    assert wrapped["badge_claimed"] is True
    assert wrapped["claimed_badge"] == response.json()
    assert escolhido not in [badge["key"] for badge in wrapped["badges"]]
    outro = logado.post("/me/wrapped/badge", json={"badge": Persona.CONSTANTE})
    assert outro.status_code == 409
    with database() as session:
        assert session.query(UserBadge).count() == 1


def test_resgate_recusa_emblema_fora_das_personas_desbloqueadas(
    logado, conta, database, subtests
):
    desbloqueadas = logado.get("/me/wrapped").json()["unlocked_personas"]
    bloqueada = next(key for key in Persona if key not in desbloqueadas)
    cadastrar(database, bloqueada)

    for badge in [bloqueada, desbloqueadas[0], "inexistente"]:
        with subtests.test(badge=badge):
            response = logado.post("/me/wrapped/badge", json={"badge": badge})

            assert response.status_code == 422
    with database() as session:
        assert session.query(UserBadge).count() == 0
