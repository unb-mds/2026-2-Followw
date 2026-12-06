from redis.asyncio.connection import SSLConnection

from api.redis import _connect


def test_conexao_vem_da_url_sem_retentativa_e_com_health_check():
    pool = _connect("rediss://:senha@redis.followw.test:6380/2").connection_pool

    assert pool.connection_class is SSLConnection
    assert pool.connection_kwargs["db"] == 2
    assert pool.connection_kwargs["password"] == "senha"
    assert pool.connection_kwargs["retry"]._retries == 0
    assert pool.connection_kwargs["health_check_interval"] == 30
