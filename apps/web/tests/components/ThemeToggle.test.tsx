import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { ThemeToggle } from '#/components/ThemeToggle';

describe('ThemeToggle', () => {
    test('começa no tema do sistema', () => {
        const markup = renderToStaticMarkup(<ThemeToggle />);

        expect(markup).toMatch(/<button\b[^>]*aria-label="Tema: Sistema. Alternar tema"/);
    });
});
