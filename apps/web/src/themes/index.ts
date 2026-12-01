import type { ThemeDefinition } from '#/themes/types';

import { christmasTheme } from '#/themes/christmas';

/** Temas oferecidos em Aparência. Um tema sazonal entra (ou sai) aqui. */
export const THEMES: readonly ThemeDefinition[] = [
    { id: 'light', label: 'Claro' },
    { id: 'dark', label: 'Escuro' },
    christmasTheme
];

// Tema padrão: o `id` de um tema acima ou 'system' para seguir o do aparelho.
export const DEFAULT_THEME = 'christmas';
