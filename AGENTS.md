# Followw UnB — instruções para agentes

## Sobre

O Followw UnB reúne dados dos sistemas da UnB, principalmente o SIGAA, em uma API independente e um
front-end, com cache para agilizar consultas.

O login usa a conta do SIGAA via CAS da UnB. A sessão do front vive em cookies cifrados. Para
terceiros, a API valida o token OAuth e a autorização no banco antes de consultar dados.

## Estrutura

```text
apps/
  api/              # API pública (FastAPI)
  web/              # Front-end web do Followw
  mobile/           # App nativo (Expo + React Native)
packages/
  core/              # queries, tipos e regras TypeScript compartilhados
  sigaa-client/      # biblioteca async que fala com o SIGAA
  unb-browser/       # biblioteca async dos sites públicos da UnB fora do SIGAA
docs/                # documentação e notas de sprint
```

Cada app ou pacote tem seu próprio `AGENTS.md` para convenções específicas, sempre leia-os ao
trabalhar nas suas respectivas pastas.

## Comandos

```fish
uv sync --all-packages  # instala o workspace Python
bun install             # instala o workspace TypeScript
bun dev                 # API e web em paralelo
bun run check           # check do core, web e mobile
bun run test            # testes do core, web e mobile
bun run generate        # sincroniza docs no Mintlify, exporta openapi.json e gera schema.gen.ts no core
uv run pytest -n auto   # testes em paralelo (requer Docker ativo para a api)
uv run pytest <pasta>   # roda apenas o pacote ou diretório desejado
uv run ruff format .    # sempre formate ao alterar o código
```

## Instruções

- Não atualize os arquivos de agentes a cada tarefa que fizer, faça-o somente se houver um novo
  contexto muito importante, ou uma alteração de regra já documentada. Não é necessário documentar
  coisas específicas de um escopo e que podem ser facilmente entendidas lendo o código.
- Os princípios desse projeto são transparência e modularidade. Sempre evite complexidade e opte por
  abstrações quando for necessário.
- O Followw atualmente segue um rolling release. Não precisa manter compatibilidade com versões
  anteriores (migrações de dados, chaves legadas, aliases), a menos que seja solicitado
  explicitamente
- Crie testes ao implementar novas features/fixes, numa pasta por feature e um arquivo por
  comportamento ou tela (passou de ~400 linhas, divida). Um arquivo de teste nunca importa outro: o
  que é compartilhado vai para `conftest.py`, `helpers.py` ou `fakes.py`. Nomeie os testes em
  português (ex.: `test_turma_fora_da_lista_retorna_404`, `test('carrega a conta autenticada')`).
- Evite longos blocos de comentários/documentação. Tente usar apenas uma linha e apenas onde for
  necessário/muito útil.
- Ao adicionar novos documentos em `docs/` ou alterar rotas da API, rode `bun run generate` para
  atualizar `docs/docs.json`, `docs/mintlify/openapi.json` e
  `packages/core/src/queries/schema.gen.ts`.
- Use meios de validar suas alterações. Você está autorizado a utilizar as variáveis
  TEST_REGISTRATION e TEST_PASSWORD para fazer login pela api ou pelo navegador.
- O app mobile espelha os recursos do site: um recurso novo ou alterado no `apps/web` também entra
  no `apps/mobile`, exceto os que ficam só no site:
  - páginas estáticas, como a política de privacidade (`/privacidade`);
  - o portal de desenvolvedores (`/developers`), que o app só abre no navegador;
  - a autorização OAuth de apps de terceiros (`/autorizar`);
  - a exclusão de conta (`/excluir-conta`);
  - a instalação do PWA (convite e instruções de instalação).
