import json


def publicar(redis, *ids: str) -> None:
    items = [{"id": id, "title": f"Aviso {id}", "message": "Texto"} for id in ids]
    redis.dados.set("followw:announcements", json.dumps(items))


def enderecar(redis, aviso: str, *usuarios: str) -> None:
    redis.dados.sadd(f"followw:announcements:{aviso}:users", *usuarios)


def ids(client) -> list[str]:
    response = client.get("/announcements")
    assert response.status_code == 200
    return [item["id"] for item in response.json()]
