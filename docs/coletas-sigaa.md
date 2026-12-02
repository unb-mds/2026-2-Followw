# Coletas em lote do SIGAA

Na raiz do monorepo, execute `uv sync --all-packages` para instalar as dependências.
Os quatro scripts consultam o SIGAA público sem login. Por padrão, gravam em
`packages/sigaa-client/data/` (abaixo, `data/`).

**Cada coleta sobrescreve seus CSVs de saída.** Para guardar outro semestre ou fazer
uma coleta parcial, escolha um destino separado com `--output` ou `--output-dir`.

Durante a gravação, cada saída reserva a pasta `.<nome-do-csv>.coleta` ao lado do arquivo.
Se o processo for encerrado à força e a pasta ficar no disco, confirme que a coleta terminou,
guarde a cópia `anterior` se houver, remova a pasta e repita a coleta completa.

```sh
uv run python packages/sigaa-client/scripts/collect_classrooms.py --semester 2026.2
uv run python packages/sigaa-client/scripts/collect_curricula.py
uv run python packages/sigaa-client/scripts/collect_professors.py
uv run python packages/sigaa-client/scripts/collect_subjects.py
```

Troque `2026.2` pelo semestre desejado. Rode `collect_subjects.py` por último, pois ele
lê os códigos de componentes citados nas turmas, nas matrizes e nas disciplinas dos docentes
em `data/`. Coletas salvas fora dessa pasta ficam fora da leitura.

## Opções por script

Todos aceitam `--workers N` para definir o número de sessões em paralelo (padrão 2).

- **Turmas** (`classrooms.csv`). `--semester AAAA.P` seleciona o semestre. Se omitido, vale
  o do formulário do SIGAA. `--unit` filtra por ID ou nome exato de unidade e pode ser repetido.
  `--output ARQUIVO` muda o destino.
- **Currículos** (`curricula.csv` e `curriculum_components.csv`). `--courses ARQUIVO` muda a
  lista de entrada (padrão `data/courses.csv`). `--year ANO` define o ano de referência
  (padrão atual). A coleta inclui matrizes ativas desse ano e dos três anteriores, mais a última
  anterior por turno. `--latest-only` mantém só o ano mais recente por turno.
  `--output-dir PASTA` muda o destino. Para filtrar por curso, use `--course ID` (repetível)
  com uma pasta de saída diferente de `data/`.
- **Docentes** (`professors.csv`, com perfis e disciplinas). `--output-dir PASTA` muda o destino.
  `--unit` filtra por ID ou nome exato, pode ser repetido e exige uma pasta diferente de `data/`.
- **Componentes** (`subjects.csv`). `--output ARQUIVO` define o catálogo a ler e regravar.
  Por padrão, a coleta preserva as linhas existentes e busca os códigos e requisitos pendentes.
  `--refresh` consulta também os componentes já gravados e preserva a linha antiga quando
  o SIGAA não devolve o componente.

## Carregar na API

`classrooms.csv` e `professors.csv` ficam fora do Git porque a oferta de turmas muda a cada
semestre e os perfis e disciplinas dos docentes mudam com frequência.

Com o banco configurado, execute na raiz:

```sh
uv run db-init
uv run db-seed-professors packages/sigaa-client/data/professors.csv
```

O primeiro comando exige `data/classrooms.csv` no caminho padrão e importa as turmas cujos
componentes constam no catálogo. O segundo é opcional e importa os perfis dos docentes.
