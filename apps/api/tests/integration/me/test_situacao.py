from .helpers import NO_CACHE, PERFIL


def test_me_traz_o_status_do_discente_e_acompanha_a_mudanca(client, sigaa):
    ativo = PERFIL.replace(
        "<td>251000000</td></tr>",
        "<td>251000000</td></tr><tr><td>Status:</td><td>ATIVO</td></tr>",
    )
    assert ativo != PERFIL
    sigaa.profile = ativo
    client.post(
        "/auth/sigaa", json={"registration": "251000000", "password": "senha123"}
    )
    assert client.get("/me").json()["status"] == "active"

    sigaa.profile = ativo.replace("ATIVO", "TRANCADO")
    assert client.get("/me", headers=NO_CACHE).json()["status"] == "TRANCADO"
