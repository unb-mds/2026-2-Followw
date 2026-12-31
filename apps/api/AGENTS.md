# Followw api — guia para agentes

API em FastAPI. Fala com o SIGAA pelo `sigaa_client` e guarda cache em Postgres (SQLAlchemy
assíncrono).

## Layout

```
api/
  core/config.py        # Settings, lido de .env
  db/                   # Base, mixins, enums, modelos e SessionmakerDep
  modules/<feature>/    # router.py, service.py, repository.py da feature (e suas tarefas de sync)
  sync/                 # Sync (SWR), Job, fila (BackgroundTasks) e worker com o registro TASKS
  academic_calendar.py  # todas as regras pelo calendário acadêmico (congelar sync, matrícula, status)
  sigaa.py              # SigaaConnection da requisição
  cookies.py            # cookies de sessão cifrados
  cache.py              # Cache-Control, age e is_stale
  errors.py             # exceções do SIGAA e do RU → HTTP, num lugar só
tests/                  # unit/ (sem Docker) e integration/<feature>/
```

## Padrões

- **Módulos.** Uma pasta por feature com `router`, registrado em `api/main.py`. Rotas sem login vão
  em `modules/public_<feature>` (prefixo `/public/<feature>`). Tag nova entra em `x-tagGroups`
  (`custom_openapi`), senão some do `/docs`.
- **Sessão web.** Token e credenciais vivem em cookies `httponly` cifrados (JWE), renovados só
  quando a requisição vai ao SIGAA. Use `SigaaConnectionDep` (abre o client sob demanda),
  `SigaaClientDep` (rotas sem cache) ou `SigaaPublicClientDep` (sem login).
- **OAuth.** Declare o escopo das rotas delegáveis com `openapi_extra=oauth(Scope...)`. Confira
  também os campos da resposta, inclusive em objetos aninhados. O aceite é validado antes do cache.
  Fora isso, OAuth muda só a autenticação: cache, sync e `Cache-Control` seguem os da web.
- **Validação** de parâmetros e corpo é feita **sempre** pelo Pydantic no router (tipos, `Field`,
  `StringConstraints` e, para regras entre campos, um modelo de query com `model_validator`). O
  service recebe valores já normalizados e só valida o que depende de banco, login ou SIGAA.
- **Erros** sobem sem tradução até `errors.py`. Só falta de cookie e `AuthenticationFailed` dão 401
  (o front trata como logout; o segundo apaga os cookies). Not found → 404, `SigaaSearchError` →
  422, o resto (inclusive `SessionExpired`) → 502.
- **Cache.** Dado que vale cache passa por um service com `Sync.resolve(tarefa, alvo, load)`
  (stale-while-revalidate). `load` lê o cache e devolve `Cached` com a validade da feature, a mesma
  do sync do login. A tarefa (`(ctx: Context[alvo]) -> None`) busca no SIGAA e grava; o alvo é a
  conta (`None`), uma turma (`OwnLink`) ou um item dela (`Item`). Tarefa nova entra em `TASKS`. Rota
  com cache ganha o `Cache-Control` pelo service; GET sem cache usa `NoStore`. A validade de cada
  dado vem de uma função `*_freshness` do service.
- **Regras de negócio** configuráveis (TTL, tolerância, limite, congelar, quem pode o quê) ficam
  numa constante ou função nomeada do módulo, nunca como literal no `load`, no router ou na query.
- **Calendário acadêmico.** Toda regra que depende dele (datas de matrícula, fim do semestre,
  tolerâncias, dias letivos) fica em `academic_calendar.py`, como função nomeada. Services e
  repositories só a chamam e nunca leem `load_academic_calendar` nem comparam datas do calendário.
- **Jobs.** O que venceu vira job (um por turma e um da conta) que roda no próprio processo depois
  da resposta (`BackgroundTasks`), sem serviço de fila. Cada job tem sessão própria do SIGAA, com
  logout no fim; nunca use a sessão do usuário num job. O Redis, se houver, descarta o job repetido
  em 30 s. Falha da origem tem uma única retentativa, 30 s depois. Um job perdido só deixa o dado
  vencido até o próximo acesso (aceitável).
- **Repositories** recebem `AsyncSession` e não fazem commit (`Database.write` faz). Nunca persista
  credenciais; grave em lote (turmas têm milhares de participantes).
- **Modelos** herdam `Base, UUIDPrimaryKeyMixin, TimestampMixin`, salvo os de chave natural
  (`subjects`, `units`); enums gravam o `.value`. Toda mudança neles leva uma
  migração em `db/migrations/versions/` na mesma PR (`docs/banco-de-dados.md`): o autogenerate não
  vê valores de enum, e os testes de `integration/migrations/` acusam o que faltar. `db-seed` semeia
  os CSVs de `packages/sigaa-client/data/` (turmas e docentes são gerados localmente e
  pulados se ausentes). O sync preserva a unidade semeada e
  resolve cursos homônimos pelo turno do perfil (diurno se ausente).
- **Settings** é instanciado no import: env de teste vai antes do primeiro import de
  `api.core.config`.

## Testes

Pela interface HTTP. `tests/unit/` tem as regras puras (sem banco nem `TestClient`) e roda sem
Docker; `tests/integration/<feature>/` tem o resto, com fixtures da feature no `conftest.py` e
constantes e funções compartilhadas no `helpers.py` da pasta. Fixtures em
`tests/integration/conftest.py`:

- `client`: Postgres via testcontainers, limpo por teste; os jobs rodam antes de o `TestClient`
  devolver a resposta, sem a espera da retentativa, e um job que quebra falha o teste.
- `api`: a app sem banco (usar o banco falha o teste), para validação e OpenAPI.
- `sigaa` (SIGAA via respx), `stub_sigaa` (`SigaaClient` trocado por `AsyncMock`; cada job abre o
  seu), `fila` (`fila.jobs` lista os jobs despachados, inclusive os gerados por outros jobs) e
  `probe_app` (app isolada para testar uma dependência).

Casos de validação de um mesmo endpoint vão num teste só, com `subtests`. A tradução dos erros do
SIGAA é testada uma vez em `test_errors.py`; cada rota testa só um caso de propagação.

## Comandos

```fish
uv run pytest apps/api       # testes da api (da raiz do monorepo)
docker compose up -d        # Postgres e Redis locais (compose.yml da raiz)
uv run db-migrate            # aplica as migrações pendentes
uv run db-seed               # semeia os CSVs existentes
uv run --directory apps/api alembic revision --autogenerate --rev-id 0002 -m "descrição"
uv run api                   # api em dev (reload on)
```

Requer `apps/api/.env` (veja `.env.example` e `core/config.py`).
