# Contribuindo com o Followw UnB

## Como contribuir

- **Relatar bugs ou propor ideias:** abra uma
  [issue](https://github.com/unb-mds/2026-2-Followw/issues) usando os templates disponíveis
  (_Feature_, _Fix_ ou _Task_). Antes de abrir, confira se já não existe uma issue semelhante.
- **Enviar código ou documentação:** crie uma branch a partir da `main` e abra um Pull Request
  vinculado à issue correspondente (`Closes #<número>`).

## Ambiente local

Siga o passo a passo de instalação e configuração na seção
[Executar localmente](README.md#executar-localmente) do `README.md`.

## Estrutura do monorepo

A organização completa das pastas, apps e pacotes do repositório está detalhada na seção
[Estrutura de Diretórios do Projeto](docs/arquitetura.md#estrutura-de-diretórios-do-projeto) da
documentação de arquitetura.

## Fluxo de trabalho

1. Atualize sua `main` e crie uma branch descritiva (ex.: `feat/nome-curto`, `fix/problema` ou
   `<numero-da-issue>-descricao-curta`).
2. Faça alterações focadas em um único objetivo — PRs menores são mais rápidas de revisar.
3. Escreva ou atualize testes cobrindo o comportamento alterado (nomeie os testes em português, ex.:
   `test_turma_fora_da_lista_retorna_404` ou `test('carrega a conta autenticada')`).
4. Se adicionou arquivos em `docs/` ou alterou rotas da API, rode:

    ```sh
    bun run generate
    ```

    Isso atualiza `docs/docs.json`, `docs/mintlify/openapi.json` e
    `packages/core/src/queries/schema.gen.ts`.

## Padrão de commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/) com descrições curtas em
português:

- `feat:` nova funcionalidade
- `fix:` correção de bug
- `docs:` alterações apenas na documentação
- `refactor:` refatoração sem mudança de comportamento
- `test:` adição ou ajuste de testes
- `chore:` manutenção, dependências ou configuração

Exemplo: `feat(oauth): adiciona página de cadastro de aplicações`

## Verificações antes de abrir a PR

O CI executa as mesmas checagens abaixo. Rode localmente antes de subir:

```sh
# Formatação e lint
bun run fmt
bun run lint

# Python (requer Docker ativo para testes de integração da API)
uv run ruff check .
uv run ruff format --check .
uv run python scripts/generate_docs.py --check
uv run pytest -n auto

# TypeScript (core e web)
bun run check
bun run test
bun run build
```

## Segurança e privacidade

- Nunca commite arquivos `.env`, chaves secretas, tokens ou credenciais reais do SIGAA.
- Em testes e exemplos, use sempre dados fictícios ou anonimizados, nunca dados reais.
- Capturas de tela podem mostrar os seus próprios dados, mas nunca dados de outros estudantes.
- Para relatar vulnerabilidades ou dúvidas técnicas em geral, entre em contato pelo e-mail
  [developers@followw.app](mailto:developers@followw.app).

## Pull Requests

Preencha o template de PR descrevendo **o que** mudou e **por quê**, e vincule a issue com
`Closes #<id>`. Após o review, mantenha o histórico limpo e aguarde todos os checks do CI passarem.

Ao enviar uma Pull Request, você concorda que os revisores possam fazer ajustes diretamente na sua
branch antes da aprovação; quando isso acontecer, as alterações feitas também passarão pela sua
revisão antes do merge.
