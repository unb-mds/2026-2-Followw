import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { THEMES } from '#/themes';
import { ThemeSlot } from '#/themes/ThemeSlot';

describe('ThemeSlot', () => {
    test('cada tema que preenche o slot ganha um invólucro identificado', () => {
        const markup = renderToStaticMarkup(<ThemeSlot name="app-overlay" />);
        const providers = THEMES.filter((theme) => theme.slots?.['app-overlay']);

        for (const { id } of providers)
            expect(markup).toContain(`class="theme-slot" data-theme-slot="${id}"`);
        expect(markup.match(/data-theme-slot=/g) ?? []).toHaveLength(providers.length);
    });

    test('temas sem o slot não renderizam nada', () => {
        const withoutSlots = THEMES.filter((theme) => !theme.slots);

        expect(withoutSlots.length).toBeGreaterThan(0);
        expect(renderToStaticMarkup(<ThemeSlot name="logo-accessory" />)).not.toContain(
            'data-theme-slot="light"'
        );
    });
});
