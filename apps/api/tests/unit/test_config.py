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
