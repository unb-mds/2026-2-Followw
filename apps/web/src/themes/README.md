# Temas

`index.ts` lista os temas de Aparência e define `DEFAULT_THEME` (um `id` ou `'system'`). Um `id`
desconhecido (por exemplo, de um tema removido) cai no tema do aparelho.

## Criar um tema sazonal

1. Crie `themes/<id>/` com `<id>.css`, que define os tokens em
   `:root[data-theme='<id>'], [data-theme='<id>']:not(:root)` e estiliza os ganchos `ui-*` dentro de
   `[data-theme='<id>'] { ... }`; mostre os slots do tema com
   `.theme-slot[data-theme-slot='<id>'] { display: contents }`.
2. Exporte um `ThemeDefinition` (`id`, `label`, `Preview?`, `slots?`) em `themes/<id>/index.ts`.
3. Registre-o em `themes/index.ts` e importe o CSS no `styles.css`.

## Remover

Apague `themes/<id>/`, a linha do import e a da lista em `themes/index.ts`, e o `@import` no
`styles.css`. Os ganchos `ui-*` e os `<ThemeSlot />` nos componentes ficam, sem efeito.
`tests/themes/modularity.test.ts` impede que o tema vaze para o resto do código.
