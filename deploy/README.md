# Deploy com Coolify

1. Crie um recurso **Docker Compose** apontando para `deploy/compose.yml` neste repositório.
2. Preencha as variáveis de `.env.example` (valores com `openssl rand -hex 32`).
3. Defina o domínio do serviço `web` (ex.: `https://followw.example.com`) e o do serviço `api` com o mesmo host e o caminho `/api` (`https://followw.example.com/api`). Confira que o Coolify remove o prefixo `/api` antes de repassar à API; sem isso, `/api/...` dá 404.
4. O Redis do compose serve só ao rate limit. Para usar outro (ex.: Upstash via `rediss://`), defina `REDIS_URL` no serviço `api`.
5. Faça o deploy. O `db-init` cria as tabelas e carrega os dados de referência.

Docentes (opcional), com o `professors.csv` gerado por `packages/sigaa-client/scripts/collect_professors.py`:

```sh
docker compose -f deploy/compose.yml run --rm --no-deps -T \
  -v "$(realpath professors.csv):/tmp/professors.csv:ro" db-init db-seed-professors /tmp/professors.csv
```
