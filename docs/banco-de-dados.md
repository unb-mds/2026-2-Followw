# Banco de dados

O esquema do PostgreSQL é versionado com [Alembic](https://alembic.sqlalchemy.org/). Cada mudança nos
modelos vem com uma migração na mesma PR, e o banco guarda em `alembic_version` até onde já foi.

| Comando                                   | O que faz                                          |
| ----------------------------------------- | -------------------------------------------------- |
| `uv run db-migrate`                       | Aplica as migrações pendentes                      |
| `uv run db-seed`                          | Semeia os CSVs de dados de referência              |
| `uv run --directory apps/api alembic ...` | Qualquer outro comando, como `current` e `history` |

Os dois primeiros só precisam de `DATABASE_URL`. Com `MIGRATION_DATABASE_URL`, as migrações usam essa
role no lugar da role da API.

## Mudar o esquema

1. Altere os modelos em `apps/api/api/db/models.py`.
2. Com o banco local migrado, gere a migração, com o próximo número da sequência:

    ```sh
    uv run --directory apps/api alembic revision --autogenerate --rev-id 0002 -m "o que mudou"
    ```

3. Revise o arquivo gerado em `apps/api/api/db/migrations/versions/`. O autogenerate não vê:
    - valores novos de um enum: escreva `op.execute("ALTER TYPE nome ADD VALUE IF NOT EXISTS 'valor'")`;
    - colunas e tabelas renomeadas, que ele apaga e recria, **perdendo os dados**;
    - preenchimento de dados antigos, necessário em toda coluna obrigatória nova.
4. Rode `uv run db-migrate` e `uv run pytest apps/api/tests/integration/migrations`.

A CI falha se os modelos e as migrações divergirem ou se duas PRs criarem migrações em paralelo. Nesse
caso, renumere a sua e aponte o `down_revision` para a que já entrou.

Durante o deploy, o código antigo e o novo usam o mesmo banco. Remover ou renomear exige duas PRs: a
primeira deixa de usar a coluna, e a segunda a apaga.

## Adotar um banco que já existe

Um banco criado pelo antigo `db-init` já tem as tabelas, então `db-migrate` falha com
`already exists`, sem mudar nada. Registre nele a versão inicial, uma única vez:

```sh
uv run --directory apps/api alembic stamp 0001
uv run --directory apps/api alembic check
uv run db-migrate
```

O `check` compara o banco com os modelos. Se ele apontar diferenças, o banco local pode ser recriado;
o de produção precisa ser corrigido antes, a partir de um backup.

## Quando uma migração falha

Cada `db-migrate` roda numa transação: se algo der errado, o banco volta a como estava. Ele espera no
máximo 5 segundos por uma tabela em uso e, com outro `db-migrate` rodando, até 60 segundos pela vez.
Corrija a migração e rode de novo.
