# Followw UnB

O Followw é open-source e reúne o SIGAA e outros serviços da UnB em um aplicativo web para
estudantes. O cardápio do RU, a busca e os fluxos de cursos são públicos. Para acompanhar seus dados
acadêmicos, você entra com a mesma matrícula e senha do SIGAA. Suas credenciais são criptografadas e
ficam salvas apenas no seu navegador. [Saiba mais](docs/seguranca.md)

> O Followw é independente e não possui vínculo oficial com a UnB ou com o SIGAA.

[Acessar o Followw](https://followw.app/) · [Documentação](https://docs.followw.app/) ·
[Requisitos no Figma](https://www.figma.com/board/JqtNZhLBFlsVIbthMYOdzB/Requisitos-Followw)

## Funcionalidades

### Sem entrar na conta

- Consultar e compartilhar o cardápio do RU por campus e refeição, com opções vegetarianas.
- Buscar matérias, cursos e docentes; conferir horários, vagas, requisitos e perfis de docentes.
- Explorar o fluxo de um curso por semestre, carga horária, pré-requisitos e correquisitos.

### Depois de entrar com o SIGAA

- Ver as aulas do dia, seus horários e locais, as turmas de outros semestres e as notícias recentes.
- Consultar turmas, notas e postagens e simular a frequência sem alterar o SIGAA.
- Ver gráficos de aprovação, reprovação e trancamento em turmas concluídas.
- Ver recomendações pelo seu fluxo e montar uma grade semanal para baixar como imagem.
- Consultar saldo e extrato do RU e abrir a carteirinha com QR code.
- Ver índices e integralização no perfil e baixar histórico e carteirinha em PDF quando disponíveis.
- Reabrir páginas e dados consultados sem internet e instalar o Followw pelo navegador.

## Telas

<table>
  <thead>
    <tr><th align="center">Início</th><th align="center">Frequência</th><th align="center">Perfil</th></tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="docs/assets/screenshots/inicio-logado.png" alt="Início após login, com aulas do dia" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/frequencia.png" alt="Frequência de uma turma com dados ilustrativos" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/perfil.png" alt="Perfil com dados ilustrativos" width="260"></td>
    </tr>
  </tbody>
  <tbody>
    <tr><td align="center"><strong>Cardápio RU</strong></td><td align="center"><strong>Postagens</strong></td><td align="center"><strong>Aprovações</strong></td></tr>
  </tbody>
  <tbody>
    <tr>
      <td align="center"><img src="docs/assets/screenshots/ru.png" alt="Cardápio do RU com opções vegetarianas" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/postagens.png" alt="Postagens de uma turma" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/estatisticas.png" alt="Gráfico de aprovações, reprovações e trancamentos de uma turma concluída" width="260"></td>
    </tr>
  </tbody>
</table>

## Estrutura do projeto

```text
apps/
├── api/              API FastAPI, autenticação e cache
└── web/              aplicação web em TanStack Start
packages/
├── core/             queries, tipos e regras compartilhados em TypeScript
├── sigaa-client/     cliente assíncrono do SIGAA
└── unb-browser/      cliente dos serviços públicos da UnB
docs/                 documentação e notas de sprint
```

## Executar localmente

Instale [Python 3.14+](https://www.python.org/), [uv](https://docs.astral.sh/uv/),
[Bun](https://bun.sh/) e [Docker com Compose](https://docs.docker.com/compose/). Execute os comandos
na raiz do repositório, salvo quando indicado.

1. Instale as dependências e crie a configuração:

    ```sh
    uv sync --all-packages
    bun install
    cp .env.example .env
    ```

    Execute o comando três vezes e preencha `JWT_SECRET_KEY`, `OAUTH_SECRET_KEY` e
    `RATE_LIMIT_SECRET_KEY` no `.env`, cada uma com um valor diferente:

    ```sh
    python -c "import secrets; print(secrets.token_urlsafe(32))"
    ```

2. Inicie os serviços, colete as turmas do semestre selecionado no SIGAA e prepare o banco:

    ```sh
    docker compose up -d
    uv run python packages/sigaa-client/scripts/collect_classrooms.py
    uv run python packages/sigaa-client/scripts/collect_subjects.py
    uv run db-init
    ```

    A API fica em <http://localhost:8000> e a documentação local, gerada das suas rotas, em
    <http://localhost:8000/docs> (em produção, redireciona para a
    [documentação](https://docs.followw.app/)). O `db-init` cria as tabelas e carrega os dados
    públicos iniciais, incluindo o `classrooms.csv` gerado localmente. Para escolher outro semestre
    ou atualizar os demais catálogos, consulte o [guia de coletas](docs/coletas-sigaa.md).

3. Inicie a API e a aplicação web juntas, da raiz:

    ```sh
    bun dev
    ```

    Para executar separadamente, use `bun dev:api` e `bun dev:web`.

    Abra <http://localhost:3000>. Para acessar seus dados acadêmicos, entre com sua conta do SIGAA.

### Testes

Na raiz do repositório, execute os testes e as verificações Python:

```sh
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

Para verificar o core e a aplicação web, também na raiz:

```sh
bun run check
bun run test
bun run build
```

## Contribuir

No momento, por conta das regras da matéria, não estamos aceitando PRs de contribuidores externos,
mas sinta-se à vontade para relatar problemas ou sugestões
[abrindo uma issue](https://github.com/unb-mds/2026-2-Followw/issues)

## Criadores

<table>
  <tbody>
  <tr>
    <td align="center" width="25%">
      <a href="https://github.com/eliabexp">
        <img src="https://avatars.githubusercontent.com/u/74092305?v=4" width="100" alt="Foto de eliabexp no GitHub"/><br>
        <sub><b>eliabe</b></sub>
      </a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/SamukaToned">
        <img src="https://avatars.githubusercontent.com/u/206484421?v=4" width="100" alt="Foto de SamukaToned no GitHub"/><br>
        <sub><b>Samuka</b></sub>
      </a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/diegolxxz">
        <img src="https://avatars.githubusercontent.com/u/53051266?v=4" width="100" alt="Foto de diegolxxz no GitHub"/><br>
        <sub><b>Diego</b></sub>
      </a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/Mendezalv">
        <img src="https://avatars.githubusercontent.com/u/198409500?v=4" width="100" alt="Foto de Mendezalv no GitHub"/><br>
        <sub><b>Kauã</b></sub>
      </a>
    </td>
  </tr>
  </tbody>
  <tbody>
  <tr>
    <td align="center" width="25%">
      <a href="https://github.com/ed9gaspar">
        <img src="https://avatars.githubusercontent.com/u/316572409?v=4" width="100" alt="Foto de ed9gaspar no GitHub"/><br>
        <sub><b>Gaspar</b></sub>
      </a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/gabrielcrzojo">
        <img src="https://avatars.githubusercontent.com/u/178046568?v=4" width="100" alt="Foto de gabrielcrzojo no GitHub"/><br>
        <sub><b>Gabriel</b></sub>
      </a>
    </td>
    <td align="center" width="25%">
      <a href="https://github.com/ratatta-na-nite">
        <img src="https://avatars.githubusercontent.com/u/210179065?v=4" width="100" alt="Foto de ratatta-na-nite no GitHub"/><br>
        <sub><b>Galvão</b></sub>
      </a>
    </td>
  </tr>
  </tbody>
</table>

> Squad 5 da matéria Métodos de Desenvolvimento de Software, com a professora Carla Rocha.
