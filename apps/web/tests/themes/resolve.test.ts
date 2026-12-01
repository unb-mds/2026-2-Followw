import { describe, expect, test } from 'bun:test';

import { isThemeChoice, resolveTheme } from '#/themes/resolve';

const themes = [
    { id: 'light', label: 'Claro' },
    { id: 'dark', label: 'Escuro' },
    { id: 'seasonal', label: 'Sazonal' }
];

describe('isThemeChoice', () => {
    test('aceita o padrão e os temas registrados', () => {
        for (const choice of ['default', 'light', 'dark', 'seasonal'])
            expect(isThemeChoice(choice, themes)).toBe(true);
    });

    test('recusa o que não está no registro', () => {
        for (const choice of ['system', 'sepia', '', null, 3])
            expect(isThemeChoice(choice, themes)).toBe(false);
    });
});

describe('resolveTheme', () => {
    test('escolha explícita ignora o sistema e o padrão', () => {
        expect(resolveTheme('dark', false, themes, 'seasonal')).toBe('dark');
        expect(resolveTheme('seasonal', true, themes, 'light')).toBe('seasonal');
    });

    test('padrão segue o tema configurado', () => {
        expect(resolveTheme('default', true, themes, 'seasonal')).toBe('seasonal');
        expect(resolveTheme('default', false, themes, 'dark')).toBe('dark');
    });

    test.each([
        [true, 'dark'],
        [false, 'light']
    ] as const)('padrão "system" segue o aparelho (escuro=%s)', (systemDark, expected) => {
        expect(resolveTheme('default', systemDark, themes, 'system')).toBe(expected);
    });

    test('tema removido do registro cai no do aparelho, sem quebrar', () => {
        const without = themes.filter((theme) => theme.id !== 'seasonal');

        expect(resolveTheme('seasonal', true, without, 'light')).toBe('dark');
        expect(resolveTheme('default', false, without, 'seasonal')).toBe('light');
    });
});
