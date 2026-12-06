import pytest
from pydantic import ValidationError

from api.core.config import Settings, settings


def test_public_url_relativa_impede_a_api_de_subir(subtests):
    for value in ("/api", "", "followw.app/api"):
        with subtests.test(value=value), pytest.raises(ValidationError):
            Settings(**{**settings.model_dump(), "public_url": value})


def test_public_url_absoluta_e_aceita():
    config = Settings(
        **{**settings.model_dump(), "public_url": "https://followw.app/api"}
    )
    assert config.public_url == "https://followw.app/api"
