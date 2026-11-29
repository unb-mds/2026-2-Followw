from api.modules.oauth.scopes import Scope


def test_materias_concluidas_exigem_o_escopo_do_historico(client, stub_sigaa, emitir):
    for scopes, status in (((), 403), ((Scope.TRANSCRIPT,), 200)):
        grant = emitir(*scopes)
        response = client.get(
            "/me/subjects", headers={"Authorization": f"Bearer {grant.access_token}"}
        )
        assert response.status_code == status, response.text
