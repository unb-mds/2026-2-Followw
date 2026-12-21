import pytest

from sigaa_client import UserLevel
from sigaa_client.private.profile import _level


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("GRADUAÇÃO", UserLevel.GRADUACAO),
        ("PÓS-GRADUAÇÃO", UserLevel.POS_GRADUACAO),
        ("LATO SENSU", UserLevel.LATO_SENSU),
        ("LATO-SENSU", UserLevel.LATO_SENSU),
        ("STRICTO SENSU", UserLevel.STRICTO_SENSU),
        ("STRICTO-SENSU", UserLevel.STRICTO_SENSU),
        ("MESTRADO", UserLevel.MESTRADO),
        ("DOUTORADO", UserLevel.DOUTORADO),
    ],
)
def test_reconhece_niveis_do_sigaa(raw, expected):
    assert _level(raw) == expected
