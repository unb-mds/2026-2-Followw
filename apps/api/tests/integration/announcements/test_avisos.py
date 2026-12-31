import json

from redis.exceptions import ConnectionError

from .helpers import enderecar, ids, publicar


def test_avisos_exigem_login(api):
    assert api.get("/announcements").status_code == 401
    assert api.post("/announcements/a/read").status_code == 401


def test_devolve_so_os_avisos_com_o_usuario_na_lista(client, redis, usuario):
    publicar(redis, "wrapped", "outro", "sem-lista")
    enderecar(redis, "wrapped", usuario, "outra-pessoa")
    enderecar(redis, "outro", "outra-pessoa")
    response = client.get("/announcements")
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == [
        {
            "id": "wrapped",
            "title": "Aviso wrapped",
            "message": "Texto",
            "media": None,
            "buttons": [{"label": "Entendi", "url": None}],
        }
    ]


def test_aviso_lido_nao_volta_e_mantem_os_demais(client, redis, usuario):
    publicar(redis, "um", "dois")
    enderecar(redis, "um", usuario)
    enderecar(redis, "dois", usuario)
    assert client.post("/announcements/um/read").status_code == 204
    assert client.post("/announcements/um/read").status_code == 204
    assert ids(client) == ["dois"]
    assert redis.dados.smembers("followw:announcements:um:read") == {usuario}


def test_leitura_de_aviso_de_outra_pessoa_nao_e_registrada(client, redis, usuario):
    publicar(redis, "um")
    assert client.post("/announcements/um/read").status_code == 204
    assert not redis.dados.exists("followw:announcements:um:read")
    assert client.post("/announcements/ID:x/read").status_code == 422


def test_ignora_avisos_invalidos_e_repetidos(client, redis, usuario, caplog):
    redis.dados.set(
        "followw:announcements",
        '[{}, null, {"id":"a:b","title":"T","message":"M"},'
        '{"id":"um","title":"Primeiro","message":"M"},'
        '{"id":"um","title":"Segundo","message":"M"}]',
    )
    enderecar(redis, "um", usuario)
    assert [item["title"] for item in client.get("/announcements").json()] == [
        "Primeiro"
    ]
    assert "announcements.invalid" in caplog.text
    redis.dados.set("followw:announcements", "invalid")
    assert ids(client) == []


def test_sem_redis_nao_ha_avisos_e_a_leitura_falha(
    client, usuario, monkeypatch, caplog
):
    assert ids(client) == []
    assert "announcements.unavailable" not in caplog.text
    assert client.post("/announcements/um/read").status_code == 503

    def fora_do_ar():
        raise ConnectionError

    monkeypatch.setattr("api.modules.announcements.service.redis_client", fora_do_ar)
    assert ids(client) == []
    assert "announcements.unavailable" in caplog.text
    assert client.post("/announcements/um/read").status_code == 503


def test_midia_aceita_imagem_e_video_de_endereco_seguro(
    client, redis, usuario, subtests
):
    enderecar(redis, "um", usuario)
    for media, aceita in (
        ({"type": "image", "url": "https://cdn.test/a.webp", "alt": "Capa"}, True),
        ({"type": "video", "url": "/avisos/a.mp4", "alt": ""}, True),
        ({"type": "image", "url": "http://cdn.test/a.webp"}, False),
        ({"type": "image", "url": "//cdn.test/a.webp"}, False),
        ({"type": "image", "url": "javascript:alert(1)"}, False),
        ({"type": "image", "url": "https://["}, False),
        ({"type": "audio", "url": "https://cdn.test/a.mp3"}, False),
    ):
        with subtests.test(media=media):
            item = {"id": "um", "title": "T", "message": "M", "media": media}
            redis.dados.set("followw:announcements", json.dumps([item]))
            served = [item["media"] for item in client.get("/announcements").json()]
            assert served == ([media] if aceita else [])


def test_botoes_aceitam_texto_e_link_seguro(client, redis, usuario, subtests):
    enderecar(redis, "um", usuario)
    fechar = {"label": "Agora não", "url": None}
    for buttons, aceita in (
        ([fechar, {"label": "Ver Wrapped", "url": "/wrapped"}], True),
        ([{"label": "Instagram", "url": "https://instagram.com/followwunb"}], True),
        ([{"label": "Início", "url": "/"}], True),
        ([], False),
        ([fechar] * 4, False),
        ([{"label": " ", "url": "/"}], False),
        ([{"label": "a" * 41}], False),
        ([{"label": "X", "url": "javascript:alert(1)"}], False),
        ([{"label": "X", "url": "//site.test"}], False),
        ([{"label": "X", "url": "http://site.test"}], False),
        ([{"label": "X", "url": "https://"}], False),
        ([{"label": "X", "url": "https://["}], False),
        ([{"label": "X", "url": "https://site.test:abc"}], False),
        ([{"label": "X", "url": "https://:80"}], False),
    ):
        with subtests.test(buttons=buttons):
            item = {"id": "um", "title": "T", "message": "M", "buttons": buttons}
            redis.dados.set("followw:announcements", json.dumps([item]))
            served = [item["buttons"] for item in client.get("/announcements").json()]
            assert served == ([buttons] if aceita else [])
