from sigaa_client import UserLevel
from sigaa_client.private.profile import _level


def test_lato_sensu_e_pos_graduacao():
    assert _level("LATO SENSU") == UserLevel.POS_GRADUACAO
