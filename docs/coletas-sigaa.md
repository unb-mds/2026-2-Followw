# Coletas em lote do SIGAA

Para preencher o banco com os dados do SIGAA, é necessário executar os scripts de coleta:

Na raiz do repositório, execute, nesta ordem:

```sh
uv run python packages/sigaa-client/scripts/collect_courses.py
uv run python packages/sigaa-client/scripts/collect_classrooms.py --semester "AAAA.P"
uv run python packages/sigaa-client/scripts/collect_curricula.py
uv run python packages/sigaa-client/scripts/collect_professors.py
uv run python packages/sigaa-client/scripts/collect_subjects.py
```

**Cada coleta sobrescreve seus CSVs.** Para outro semestre ou uma coleta parcial, use um destino
separado com `--output` (`--output-dir` nos currículos).

## Opções

Todos, exceto cursos, aceitam `--workers N` (sessões em paralelo, padrão 4).

- **Cursos** (`courses.csv`): `--output` e `--units` (padrão `data/units.csv`, que liga o código da
  unidade do cabeçalho da lista ao id). Falha se algum código não casar com uma só unidade.
- **Turmas** (`classrooms.csv`): `--semester AAAA.P` (padrão: o do formulário do SIGAA), `--unit`
  (ID ou nome exato, repetível) e `--output`.
- **Currículos** (`curricula.csv` e `curriculum_components.csv`): `--year` (padrão: o atual),
  `--latest-only`, `--courses` (lista de entrada, padrão `data/courses.csv`), `--course ID`
  (repetível) e `--output-dir`. `--course` exige um `--output-dir` diferente de `data/`. A coleta
  inclui as matrizes inativas e todas as ativas até o ano escolhido. Se só houver matrizes ativas
  futuras no turno, coleta as mais recentes dele. `--latest-only` mantém apenas as ativas mais
  recentes por turno.
- **Docentes** (`professors.csv`): `--unit` (ID ou nome exato, repetível) e `--output`. `--unit`
  exige um `--output` diferente de `data/professors.csv`.
- **Componentes** (`subjects.csv`): `--output` e `--refresh`. Por padrão mantém as linhas existentes
  e busca só o que falta; `--refresh` consulta tudo de novo e preserva a linha antiga se o SIGAA não
  devolver o componente.

## Regras

- A falha em um componente não derruba a coleta: ele fica de fora (ou com a linha antiga) e é
  listado no fim.
- Durante a gravação, cada saída reserva a pasta `.<nome-do-csv>.coleta`. Se ela já existir, o
  script aborta antes de coletar. Se for sobra de um processo morto, confirme que nenhuma coleta
  está rodando, guarde a cópia `anterior` (se houver), remova a pasta e refaça a coleta.

## Carregar no banco

`classrooms.csv` e `professors.csv` ficam fora do git: turmas mudam a cada semestre e os perfis dos
docentes mudam com frequência. Com o banco configurado:

```sh
uv run db-migrate
uv run db-seed
```

O seed carrega os CSVs de `data/` e pula os que não existirem. As turmas só entram se o componente
constar no catálogo, e os docentes entram depois delas. Matrizes ausentes da coleta ficam inativas
no banco, preservando seus componentes e vínculos.

Turmas gravadas que o CSV não traz são mantidas. Com `uv run db-seed --replace-semester`, as dos
semestres presentes no CSV que ele não traz são apagadas, junto com participantes, posts e vínculos.
Os demais semestres não mudam.
