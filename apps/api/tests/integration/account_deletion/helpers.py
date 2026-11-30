from base64 import urlsafe_b64encode
from hashlib import sha256


def authorization(client, application):
    verifier = "v" * 43
    response = client.get(
        "/oauth/authorize",
        params={
            "response_type": "code",
            "client_id": application["client_id"],
            "redirect_uri": application["redirect_uris"][0],
            "scope": "profile:read",
            "code_challenge_method": "S256",
            "code_challenge": urlsafe_b64encode(sha256(verifier.encode()).digest())
            .decode()
            .rstrip("="),
        },
    )
    assert response.status_code == 200
    return response.json()["request_token"], verifier


def expired_cookies(jar) -> set[str]:
    """Nomes que a resposta mandou o navegador apagar."""
    return {
        name
        for name, morsel in jar.items()
        if morsel.value == "" and str(morsel["max-age"]) in ("0", "")
    }
