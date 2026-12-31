import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sigaa_client.config import CLASSROOMS_PATH, DASHBOARD_PATH, PORTAL_PATH

PERFIL = """
<html><body><div id="perfil-docente">
  <div class="info-docente"><p class="nome">NOME DISCENTE</p></div>
  <table>
    <tr><td>Matrícula:</td><td>251000000</td></tr>
    <tr><td>Curso:</td><td>ENGENHARIA DE SOFTWARE/FCTE - Bacharelado</td></tr>
    <tr><td>Nível:</td><td>GRADUAÇÃO</td></tr>
  </table>
</div></body></html>
"""

FORM_CAS = """
<html><body><form action="/sso-server/login;jsessionid=ABC?service=x" method="post">
  <input type="text" name="username" />
  <input type="password" name="password" />
  <input type="hidden" name="lt" value="LT-1" />
</form></body></html>
"""

# Recorte da resposta real do CAS a credenciais inválidas.
FORM_CAS_RECUSADO = FORM_CAS.replace(
    'method="post">',
    'method="post"><p id="errors" class="login-error">Credenciais inválidas.</p>',
)


class FakeSigaa:
    """SIGAA de mentira no nível HTTP: valida a senha e exige o JSESSIONID.

    A app monta o `SigaaClient` por conta própria, sem gancho para injetar um
    transport, então o dublê vive onde a app não manda: no socket.
    """

    def __init__(self, password: str = "senha123") -> None:
        self.password = password
        self.valid_tokens: set[str] = set()
        self.logins = 0
        self.logouts = 0
        self.unavailable = False
        self.mode = "normal"
        self.profile = PERFIL
        self.grades = "<h3>Relatório de Notas do(a) Aluno(a)</h3>"
        self.profile_status = 200
        self.profile_requests = 0
        self.classrooms = '<html><body><table class="listagem"></table></body></html>'
        self.classrooms_status = 200
        self.classrooms_requests = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.unavailable:
            raise httpx.ConnectError("SIGAA fora do ar", request=request)

        if request.url.host == "autenticacao.unb.br":
            return self._cas(request)
        return self._sigaa(request)

    def _cas(self, request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, text=FORM_CAS)

        payload = dict(httpx.QueryParams(request.content.decode()))
        if payload.get("password") != self.password:
            return httpx.Response(200, text=FORM_CAS_RECUSADO)

        return httpx.Response(
            302,
            headers={"location": "https://sigaa.unb.br/sigaa/login/cas?ticket=ST-1"},
        )

    def _sigaa(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path

        if path == "/sigaa/login/cas":
            self.logins += 1
            token = f"app14~TOKEN{self.logins}"
            headers = {"location": DASHBOARD_PATH}
            if self.mode != "sem_cookie":
                self.valid_tokens.add(token)
                headers["set-cookie"] = f"JSESSIONID={token}; Path=/"
            return httpx.Response(302, headers=headers)

        if path == "/sigaa/verTelaLogin.do":
            return httpx.Response(200, text=FORM_CAS)

        if path == "/sigaa/logar.do":
            self.logouts += 1
            self.valid_tokens.discard(_cookie(request, "JSESSIONID"))
            return httpx.Response(200, text="<html>saiu</html>")

        if _cookie(request, "JSESSIONID") not in self.valid_tokens:
            return httpx.Response(
                302, headers={"location": "https://sigaa.unb.br/sigaa/verTelaLogin.do"}
            )
        if path == PORTAL_PATH:
            return httpx.Response(302, headers={"location": DASHBOARD_PATH})
        if path == CLASSROOMS_PATH:
            self.classrooms_requests += 1
            return httpx.Response(self.classrooms_status, text=self.classrooms)

        if path == "/sigaa/portais/discente/discente.jsf" and request.method == "POST":
            return httpx.Response(200, text=self.grades)
        self.profile_requests += 1

        page = self.profile.replace(
            "</body>",
            """
<form id="menu:form_menu_discente" action="/sigaa/portais/discente/discente.jsf">
<input type="hidden" name="javax.faces.ViewState" value="j_id1"/>
</form></body>""",
        )
        return httpx.Response(self.profile_status, text=page)


def _cookie(request: httpx.Request, name: str) -> str | None:
    for part in request.headers.get("cookie", "").split(";"):
        key, _, value = part.strip().partition("=")
        if key == name:
            return value

    return None


@pytest.fixture
def historico_valido(monkeypatch):
    from unittest.mock import AsyncMock

    from sigaa_client import Transcript
    from sigaa_client.private.documents import Documents

    read = AsyncMock(
        return_value=Transcript(
            curriculum_code="100/1", valid_from="2020.1", components=()
        )
    )
    monkeypatch.setattr(Documents, "get_transcript", read)
    return read


@pytest.fixture
def sigaa():
    """Intercepta só o SIGAA e o CAS — o transport ASGI do TestClient passa reto."""
    fake = FakeSigaa()
    with respx.mock:
        respx.route(host__in=["sigaa.unb.br", "autenticacao.unb.br"]).mock(
            side_effect=fake
        )
        yield fake


class Fila:
    """Os jobs que a app agendou (e os que eles geraram) e os que quebraram."""

    def __init__(self) -> None:
        self.jobs: list = []
        self.erros: list[Exception] = []


@pytest.fixture
def fila(monkeypatch):
    """Registra cada job despachado e roda a retentativa sem a espera."""
    from api.sync import worker

    fila = Fila()
    claim, run_job = worker.claim, worker.run_job

    async def registrar(job):
        fila.jobs.append(job)
        return await claim(job)

    async def rodar(db, job):
        try:
            return await run_job(db, job)
        except Exception as error:
            fila.erros.append(error)
            raise

    monkeypatch.setattr(worker, "claim", registrar)
    monkeypatch.setattr(worker, "run_job", rodar)
    monkeypatch.setattr(worker, "RETRY_DELAY", 0)
    return fila


class RedisDeTeste:
    """O Redis em memória que a app usa e um client síncrono para inspecioná-lo."""

    def __init__(self) -> None:
        from fakeredis import FakeRedis, FakeServer

        self.server = FakeServer()
        self.dados = FakeRedis(server=self.server, decode_responses=True)


@pytest.fixture
def redis(monkeypatch):
    """Liga o Redis (fakeredis no lugar do servidor de `REDIS_URL`)."""
    from fakeredis import FakeAsyncRedis

    from api.core.config import settings

    fake = RedisDeTeste()
    monkeypatch.setattr(
        settings, "redis_url", "redis://:redis-secret@redis.followw.test:6379"
    )
    monkeypatch.setattr("api.redis._client", None)
    monkeypatch.setattr(
        "api.redis._connect", lambda url: FakeAsyncRedis(server=fake.server)
    )
    return fake


@pytest.fixture(scope="session")
def postgres():
    """Banco Postgres em container para a sessão de testes."""
    from alembic import command
    from sqlalchemy import create_engine
    from testcontainers.community.postgres import PostgresContainer

    from api.db.migrations import alembic_config

    with PostgresContainer("postgres:18-alpine", driver="psycopg") as container:
        engine = create_engine(container.get_connection_url())
        with engine.begin() as conn:
            command.upgrade(alembic_config(conn), "head")
        yield engine
        engine.dispose()


@pytest.fixture
def database(postgres):
    """Sessão síncrona limpa a cada teste; a app usa a versão async."""
    from sqlalchemy import text
    from sqlalchemy.orm import sessionmaker

    from api.db.base import Base
    from api.db.models import Unit

    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    sessions = sessionmaker(postgres, expire_on_commit=False)
    with sessions.begin() as session:
        session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
        session.add(Unit(id=673, code="FCTE", name="CAMPUS UNB GAMA"))
    return sessions


@pytest.fixture
def async_database(database):
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    url = database.kw["bind"].url.set(drivername="postgresql+asyncpg")
    # Sem pool: o teste pode usar a sessão em mais de um event loop.
    engine = create_async_engine(url, poolclass=NullPool)
    yield async_sessionmaker(engine, expire_on_commit=False)
    engine.sync_engine.dispose()


@pytest.fixture
def client(async_database, fila):
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from api.db.main import get_sessionmaker
    from api.main import app

    # A app reaproveita conexões como em produção, no event loop fixo do client.
    engine = create_async_engine(async_database.kw["bind"].url)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    app.dependency_overrides[get_sessionmaker] = lambda: sessions
    with TestClient(app) as client:
        yield client
        client.portal.call(engine.dispose)
    app.dependency_overrides.clear()
    # O worker engole o erro do job para não derrubar os outros; o teste não.
    assert fila.erros == []


@pytest.fixture
def id_da_turma(database):
    """O `id` servido da turma que o SIGAA abre por `front_end_id`."""
    from sqlalchemy import select

    from api.db.models import ClassroomParticipant

    def resolve(front_end_id: str) -> str:
        with database() as session:
            found = session.scalar(
                select(ClassroomParticipant.classroom_id)
                .where(ClassroomParticipant.front_end_id == front_end_id)
                .limit(1)
            )
        assert found is not None, f"turma {front_end_id} fora do cache"
        return str(found)

    return resolve


@pytest.fixture
def api():
    """A app sem Postgres, para validação e OpenAPI: usar o banco falha o teste."""
    from api.db.main import get_sessionmaker
    from api.main import app

    def banco_proibido(*args, **kwargs):
        pytest.fail("Este teste não deveria usar o banco")

    app.dependency_overrides[get_sessionmaker] = lambda: banco_proibido
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
def probe_app():
    """Monta uma app isolada por teste para exercitar dependências sem rota.

    Um `include_router` na app global vazaria a rota de sonda para os outros
    testes e deixaria o resultado na mão da ordem de coleta.
    """

    from api.errors import EXCEPTION_HANDLERS

    def _build(handler) -> TestClient:
        app = FastAPI(exception_handlers=EXCEPTION_HANDLERS)
        app.get("/probe")(handler)
        return TestClient(app)

    return _build


@pytest.fixture
def stub_sigaa(monkeypatch):
    """Troca o `SigaaClient` por dublês de método, para testar o cache sem HTML.

    Só o client muda: conexão, cookies e tradução de erros continuam os da app.
    `created` conta quantos clients a app abriu; cada job abre o seu.
    """
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock

    from sigaa_client import (
        ClassroomFrequency,
        ClassroomProgress,
        DocumentUnavailable,
        UserLevel,
        UserProfile,
    )

    client = SimpleNamespace(
        authenticate=AsyncMock(return_value="app14~STUB"),
        logout=AsyncMock(),
        aclose=AsyncMock(),
        documents=SimpleNamespace(
            get_transcript=AsyncMock(side_effect=DocumentUnavailable("Sem histórico")),
        ),
        enrollments=SimpleNamespace(get_enrollment_receipt_html=AsyncMock()),
        vacation_enrollments=SimpleNamespace(
            change_vacation_enrollment=Mock(),
            list_vacation_classrooms=AsyncMock(),
            get_vacation_enrollment_receipt=AsyncMock(),
            get_vacation_enrollment_receipt_html=AsyncMock(),
        ),
        profile=SimpleNamespace(
            get_profile=AsyncMock(
                return_value=UserProfile(
                    name="NOME DISCENTE",
                    registration="251000000",
                    photo=None,
                    bio=None,
                    unit="FCTE",
                    course="ENGENHARIA DE SOFTWARE",
                    degree="Bacharelado",
                    shift=None,
                    entry_semester=None,
                    integralization=35,
                    workload=None,
                    ira=3.5,
                    mp=4.0,
                    level=UserLevel.GRADUACAO,
                )
            )
        ),
        classrooms=SimpleNamespace(
            list_classrooms=AsyncMock(return_value=[]),
            list_classroom_members=AsyncMock(return_value=[]),
            get_classroom_statistics=AsyncMock(return_value=()),
            get_classroom_teaching_plan=AsyncMock(return_value=None),
            get_classroom_frequency=AsyncMock(
                return_value=ClassroomFrequency(
                    progress=ClassroomProgress(taught=0, total=0, percentage=0)
                )
            ),
            list_classroom_posts=AsyncMock(return_value=[]),
            list_grades=AsyncMock(return_value=[]),
        ),
    )

    client.created = Mock(return_value=client)

    def reset() -> None:
        """Zera as chamadas registradas, mantendo os retornos configurados."""
        for mock in (
            client.created,
            client.authenticate,
            client.logout,
            client.aclose,
            *vars(client.profile).values(),
            *vars(client.classrooms).values(),
            *vars(client.enrollments).values(),
            *vars(client.vacation_enrollments).values(),
        ):
            mock.reset_mock()

    client.reset = reset
    monkeypatch.setattr("api.sigaa.SigaaClient", client.created)
    return client
