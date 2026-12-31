export type Theme = 'system' | 'light' | 'dark';

export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];

export const THEME_LABELS: Record<Theme, string> = {
    system: 'Padrão do dispositivo',
    light: 'Claro',
    dark: 'Escuro'
};

export function isTheme(value: unknown): value is Theme {
    return THEMES.some((theme) => theme === value);
}
