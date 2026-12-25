from unittest.mock import AsyncMock

from redis.exceptions import ConnectionError
from sigaa_client import Credentials


def test_avisos_exigem_login(api):
    assert api.get("/announcements").status_code == 401


def test_avisos_do_redis(api, cookies, monkeypatch, caplog):
    api.cookies.update(
        cookies(refresh=Credentials(registration="251000000", password="senha123"))
    )
    redis = AsyncMock()
    monkeypatch.setattr("api.modules.announcements.service.redis_client", lambda: redis)
    redis.get.return_value = b'[{"id":"1","title":"Oi","message":"Novidade"}]'
    response = api.get("/announcements")
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == [{"id": "1", "title": "Oi", "message": "Novidade"}]
    redis.get.assert_awaited_once_with("followw:announcements")
    redis.get.return_value = b"""[
        {"id":"1","title":"Primeiro","message":"A"},
        {"id":"2","title":"Segundo","message":"B"},
        {"id":" 1 ","title":"Duplicado","message":"C"}
    ]"""
    assert [item["title"] for item in api.get("/announcements").json()] == [
        "Primeiro",
        "Segundo",
    ]
    assert "announcements.invalid" in caplog.text
    redis.get.return_value = b'[{},{"id":"2","title":"Ok","message":"Aviso"},null]'
    assert api.get("/announcements").json() == [
        {"id": "2", "title": "Ok", "message": "Aviso"}
    ]
    redis.get.return_value = b"invalid"
    assert api.get("/announcements").json() == []
    for error in (ConnectionError(), TimeoutError()):
        redis.get.side_effect = error
        assert api.get("/announcements").json() == []
    monkeypatch.setattr("api.modules.announcements.service.redis_client", lambda: None)
    assert api.get("/announcements").json() == []
