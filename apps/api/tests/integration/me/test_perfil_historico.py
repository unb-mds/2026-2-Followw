from sigaa_client import SessionExpired

from .helpers import CREDENCIAIS, NO_CACHE


def test_perfil_em_cache_disponivel_sem_historico(client, cookies, stub_sigaa):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    assert client.get("/me").status_code == 200
    read = stub_sigaa.documents.get_transcript
    read.reset_mock()

    result = client.get("/me", headers={"Cache-Control": "only-if-cached"})

    assert result.status_code == 200
    assert result.json()["curriculum_sigaa_id"] is None
    read.assert_not_awaited()


def test_perfil_disponivel_quando_sessao_expira_so_no_pdf(client, cookies, stub_sigaa):
    client.cookies.update(cookies(refresh=CREDENCIAIS))
    read = stub_sigaa.documents.get_transcript
    read.side_effect = SessionExpired("Sessão expirou ao baixar o PDF.")

    result = client.get("/me", headers=NO_CACHE)

    assert result.status_code == 200
    assert result.json()["ira"] == 3.5
    read.assert_awaited_once_with("251000000")
