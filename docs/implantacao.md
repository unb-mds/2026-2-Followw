# Implantação

O Followw roda na Oracle Cloud, gerenciado pelo Coolify (Traefik como proxy). Cada deploy é um
rolling update: o container novo sobe, fica healthy e só então o antigo é derrubado.

O Coolify só faz rolling update em Applications, não em recursos Docker Compose. Por isso há duas
Applications com o mesmo repositório e o `deploy/Dockerfile`, uma por target.

## Applications

| Application | Build pack | Base directory | Dockerfile           | Target | Porta | Domínio                   |
| ----------- | ---------- | -------------- | -------------------- | ------ | ----- | ------------------------- |
| `api`       | Dockerfile | `/`            | `/deploy/Dockerfile` | `api`  | 8000  | `https://followw.app/api` |
| `web`       | Dockerfile | `/`            | `/deploy/Dockerfile` | `web`  | 3000  | `https://followw.app`     |

- Branch `main` com deploy automático a cada push (webhook ou GitHub App). Não espera a CI.
- Healthcheck do painel desativado: o Coolify usa o `HEALTHCHECK` de cada target do Dockerfile.
- Na `api`, **Advanced > Path prefixes** em _Strip prefixes_ (padrão): a API recebe `/health`, não
  `/api/health`, e `root_path="/api"` cuida dos links.
- Na `api`, **Network Aliases** em `followw-api`. O SSR do web chama `http://followw-api:8000`. Como
  o nome do container muda a cada deploy, o alias é o endereço estável.
- As duas Applications precisam estar na mesma rede Docker (mesmo servidor e destino).

## Variáveis

As variáveis de cada Application estão em `deploy/.env.example`. `RATE_LIMIT_SECRET_KEY` precisa ser
igual na `api` e no `web`. Sem as variáveis `SERVICE_URL_*` do Compose, `PUBLIC_URL` e
`CORS_ORIGINS` são explícitas. `VITE_POSTHOG_KEY` e `VITE_POSTHOG_HOST` do `web` devem ser marcadas
como _Build Variable_.

`FORWARDED_ALLOW_IPS` (api) e `FOLLOWW_TRUST_PROXY=1` (web) fazem a API e o web lerem o IP real do
cliente em `X-Forwarded-For`, e só valem atrás do Traefik.

## Banco

O `db-init` não roda no deploy. Rode no terminal da Application `api` (`db-init`):

- no primeiro deploy, para criar as tabelas e semear os dados de referência;
- depois de um deploy que adicione tabelas ou dados semeados.

O `db-init` não altera colunas de tabelas existentes. Como os dois containers atendem durante o
rolling update, mantenha o esquema compatível com a versão anterior.

Se `user_data_deletions` já existe, adicione as colunas opcionais antes do merge que ativa o
feedback de exclusão. O push na `main` dispara o deploy automaticamente.

```sql
ALTER TABLE user_data_deletions
    ADD COLUMN IF NOT EXISTS reason varchar,
    ADD COLUMN IF NOT EXISTS comment varchar;
```

## Limites do rolling update

- Jobs de sync em memória são perdidos quando o container antigo recebe SIGTERM. O dado vencido é
  reagendado no próximo acesso (veja [Cache e sincronização](/cache-e-sincronizacao)).
- Durante a troca, os dois containers atendem ao mesmo tempo.

## Migrar do Compose

1. Crie as duas Applications com os valores acima e as variáveis do `deploy/.env.example`.
2. Rode `db-init` na `api` se o banco ainda não estiver semeado.
3. Mova o domínio do recurso Compose para as Applications e remova o recurso antigo.
