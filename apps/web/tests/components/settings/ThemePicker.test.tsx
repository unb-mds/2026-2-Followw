import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { ThemePicker } from '#/components/settings/ThemePicker';
import { ThemePreview } from '#/components/settings/ThemePreview';
import { DEFAULT_THEME, THEMES } from '#/themes';

describe('ThemePicker', () => {
    test('oferece o padrão e cada tema registrado como opção de rádio', () => {
        const markup = renderToStaticMarkup(<ThemePicker />);
        const values = [...markup.matchAll(/<input[^>]*type="radio"[^>]*value="([^"]+)"/g)].map(
            (match) => match[1]
        );

        expect(values).toEqual(['default', ...THEMES.map((theme) => theme.id)]);
        expect(markup).toContain('Padrão');
        for (const { label } of THEMES) expect(markup).toContain(label);
    });

    test('sem escolha salva, o padrão vem marcado', () => {
        const markup = renderToStaticMarkup(<ThemePicker />);
        const checked = [...markup.matchAll(/<input[^>]*checked=""[^>]*value="([^"]+)"/g)];

        expect(checked.map((match) => match[1])).toEqual(['default']);
    });

    test('o grupo é nomeado para leitores de tela', () => {
        expect(renderToStaticMarkup(<ThemePicker />)).toContain('Tema da interface');
    });

    test('a miniatura do padrão mostra o tema padrão configurado', () => {
        const markup = renderToStaticMarkup(<ThemePicker />);

        if (THEMES.some((theme) => theme.id === DEFAULT_THEME))
            expect(markup).toContain(`data-theme="${DEFAULT_THEME}"`);
        else expect(markup).toContain('data-theme="dark"');
    });
});

describe('ThemePreview', () => {
    test.each(THEMES.map((theme) => theme.id))('mostra a tela no tema %s', (id) => {
        const markup = renderToStaticMarkup(<ThemePreview theme={id} />);

        expect(markup).toContain(`data-theme="${id}"`);
        expect(markup.match(/data-theme=/g)).toHaveLength(1);
    });

    test('o sistema divide a miniatura entre claro e escuro', () => {
        const markup = renderToStaticMarkup(<ThemePreview theme="system" />);

        expect(markup).toContain('data-theme="light"');
        expect(markup).toContain('data-theme="dark"');
    });
});
