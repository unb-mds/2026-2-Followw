from traceback import format_exception

import pytest
from pydantic import ValidationError

from api.core.config import Settings, settings


def test_public_url_relativa_impede_a_api_de_subir(subtests):
    for value in ("/api", "", "followw.app/api", "https://"):
        with subtests.test(value=value), pytest.raises(ValidationError):
            Settings(**{**settings.model_dump(), "public_url": value})


def test_public_url_absoluta_normaliza_barras(subtests):
    cases = [
        ("https://followw.app/api", "https://followw.app/api"),
        ("https://followw.app//api", "https://followw.app/api"),
        ("https://followw.app//api/", "https://followw.app/api"),
        ("http://localhost:8000/", "http://localhost:8000"),
    ]
    for value, expected in cases:
        with subtests.test(value=value):
            config = Settings(**{**settings.model_dump(), "public_url": value})
            assert config.public_url == expected


def test_cors_origins_remove_barra_final():
    config = Settings(
        **{
            **settings.model_dump(),
            "cors_origins": ["https://followw.app/", "http://localhost:3000"],
        }
    )
    assert config.cors_origins == ["https://followw.app", "http://localhost:3000"]


def test_redis_url_invalida_impede_a_api_de_subir(subtests):
    invalid = (
        "localhost:6379",
        "http://localhost:6379",
        "redis://",
        "rediss://:senha@",
        "unix://",
        "redis://localhost:abc",
    )
    for value in invalid:
        with subtests.test(value=value), pytest.raises(ValidationError):
            Settings(**{**settings.model_dump(), "redis_url": value})


def test_erro_de_redis_url_oculta_credenciais_e_valores_invalidos(subtests):
    for url in (
        "redis://u-teste:p-teste@r:segredo-porta",
        "redis://r?db=segredo-opcao",
    ):
        with subtests.test(url=url):
            with pytest.raises(ValidationError, match="redis_url") as error:
                Settings(**{**settings.model_dump(), "redis_url": url})
            message = "".join(format_exception(error.value))
            for secret in ("u-teste", "p-teste", "segredo-porta", "segredo-opcao"):
                assert secret not in message


def test_redis_url_valida_ou_vazia_e_aceita(subtests):
    cases = [
        ("", None),
        (None, None),
        ("redis://localhost:6379", "redis://localhost:6379"),
        (
            "rediss://:senha@redis.followw.test:6380/2",
            "rediss://:senha@redis.followw.test:6380/2",
        ),
        ("unix:///tmp/redis.sock", "unix:///tmp/redis.sock"),
    ]
    for value, expected in cases:
        with subtests.test(value=value):
            config = Settings(**{**settings.model_dump(), "redis_url": value})
            assert config.redis_url == expected
