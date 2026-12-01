import type { ThemeDefinition } from '#/themes/types';

/** Vale a escolha `default` ou o `id` de um tema registrado. */
export function isThemeChoice(value: unknown, themes: readonly ThemeDefinition[]): value is string {
    return value === 'default' || themes.some((theme) => theme.id === value);
}

/** Tema que vai para a tela; qualquer id fora do registro (ou 'system') segue o do aparelho. */
export function resolveTheme(
    choice: string,
    systemDark: boolean,
    themes: readonly ThemeDefinition[],
    defaultTheme: string
): string {
    const chosen = choice === 'default' ? defaultTheme : choice;
    if (themes.some((theme) => theme.id === chosen)) return chosen;
    return systemDark ? 'dark' : 'light';
}
