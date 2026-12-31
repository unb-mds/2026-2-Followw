![Followw UnB](docs/assets/readme-cover.png)

O Followw é open-source e reúne o SIGAA e outros serviços da UnB em um aplicativo web para
estudantes. O cardápio do RU, a busca e os fluxos de cursos são públicos. Para acompanhar seus dados
acadêmicos, você entra com a mesma matrícula e senha do SIGAA. A sessão da aplicação web fica em
cookies cifrados no navegador. [Saiba mais](docs/seguranca.md)

> O Followw é independente e não possui vínculo oficial com a UnB ou com o SIGAA.

[Acessar o Followw](https://followw.app/) · [Documentação](https://docs.followw.app/) ·
[Requisitos no Figma](https://www.figma.com/board/JqtNZhLBFlsVIbthMYOdzB/Requisitos-Followw)

## Funcionalidades

### Sem entrar na conta

- Consultar e compartilhar o cardápio do RU por campus e refeição, com opções vegetarianas.
- Buscar matérias, cursos e docentes; conferir horários, vagas, requisitos e perfis de docentes.
- Explorar o fluxo de um curso por semestre, carga horária, pré-requisitos e correquisitos.
- Consultar o calendário acadêmico, selecionar dias de meses anteriores e acompanhar as próximas
  datas importantes do semestre.

### Depois de entrar com o SIGAA

- Ver as aulas do dia, seus horários e locais, as turmas de outros semestres e as notícias recentes.
- Acompanhar os dias até o fim das aulas e a porcentagem de conclusão do período na página inicial.
- Consultar turmas, notas, plano de ensino e postagens; baixar os materiais disponíveis.
- Acompanhar a frequência em lista ou calendário. Nas aulas sem chamada oficial, alternar entre
  presença, falta e não registrada, com atualização da barra, sem alterar o SIGAA.
- Responder à avaliação institucional e consultar o prazo e a confirmação de conclusão.
- Reunir as datas oficiais e as avaliações das turmas no calendário acadêmico. A visão geral mostra
  até oito próximos eventos e se renova conforme os dias passam.
- Ver gráficos de aprovação, reprovação e trancamento em turmas concluídas.
- Ver recomendações pelo seu fluxo e montar uma grade semanal para baixar como imagem.
- Consultar saldo e extrato do RU e abrir a carteirinha com QR code.
- Ver índices e integralização no perfil e baixar histórico e carteirinha em PDF quando disponíveis.
- Reabrir páginas e dados consultados sem internet e instalar o Followw pelo navegador.
- Usar a interface em telas de celular e desktop, com temas claro e escuro.

## Telas

Capturas da interface mobile atual com dados acadêmicos ilustrativos e avatar genérico, sem fotos de
estudantes. Os calendários e os prazos abaixo usam dezembro de 2026 como referência.

<!-- markdownlint-disable MD033 -->

<table>
  <thead>
    <tr><th align="center">Início</th><th align="center">Frequência</th><th align="center">Perfil</th></tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="docs/assets/screenshots/inicio-logado.jpg" alt="Início com aulas do dia, prévia do RU, avaliação institucional e progresso do período de aulas" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/frequencia.jpg" alt="Lista de aulas com presenças, faltas e aula ainda não registrada" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/perfil.jpg" alt="Perfil ilustrativo com avatar genérico, índices acadêmicos, progresso e documentos" width="260"></td>
    </tr>
  </tbody>
  <tbody>
    <tr><td align="center"><strong>Cardápio RU</strong></td><td align="center"><strong>Postagens</strong></td><td align="center"><strong>Aprovações</strong></td></tr>
  </tbody>
  <tbody>
    <tr>
      <td align="center"><img src="docs/assets/screenshots/ru.jpg" alt="Cardápio do RU com prato principal e alternativas vegetarianas" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/postagens.jpg" alt="Postagens de uma turma com notícias, avaliações, tópicos de aula e materiais" width="260"></td>
      <td align="center"><img src="docs/assets/screenshots/estatisticas.jpg" alt="Resultados ilustrativos de uma turma concluída e resumo de frequência" width="260"></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-enable MD033 -->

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
    uv run db-migrate
    uv run db-seed
    ```

    A API fica em <http://localhost:8000> e a documentação local, gerada das suas rotas, em
    <http://localhost:8000/docs>. O `db-migrate` cria e atualiza as tabelas, e o
    `db-seed` carrega os dados públicos iniciais, incluindo o `classrooms.csv` gerado localmente.
    Para escolher outro semestre ou atualizar os demais catálogos, consulte o
    [guia de coletas](docs/coletas-sigaa.md). Para mudar as tabelas ou aproveitar um banco local
    antigo, veja [Banco de dados](docs/banco-de-dados.md).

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

Para verificar o core e a aplicação web:

```sh
bun run check
bun run test
bun run build
```

## Contribuir

Contribuições são bem-vindas! Para relatar um problema ou sugerir uma ideia,
[abra uma issue](https://github.com/unb-mds/2026-2-Followw/issues). Para enviar código ou
documentação, crie uma branch a partir da `main` e abra um Pull Request vinculado à issue. O
[guia de contribuição](CONTRIBUTING.md) explica o fluxo de trabalho, o padrão de commits e as
verificações que rodam no CI.

## Criadores

<!-- markdownlint-disable MD033 -->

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

<!-- markdownlint-enable MD033 -->

> Squad 5 da matéria Métodos de Desenvolvimento de Software, com a professora Carla Rocha.
