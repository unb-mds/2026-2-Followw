import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { PERSONAS, PersonaIcon, personaSvg } from '#/components/wrapped/PersonaArt';

describe('desenhos das personalidades', () => {
    test('toda personalidade tem desenho com degradê e brilhos', () => {
        for (const persona of PERSONAS) {
            const markup = renderToStaticMarkup(<PersonaIcon persona={persona} />);

            expect(markup).toContain('linearGradient');
            expect(markup.match(/<path/g)?.length).toBeGreaterThan(3);
        }
    });

    test('o SVG do canvas sai com as cores resolvidas, sem variáveis', () => {
        const svg = personaSvg('foguete', (token) => `cor(${token})`);

        expect(svg).toContain('cor(--color-wrapped-lime)');
        expect(svg).toContain('stop-color="cor(--color-wrapped-red)"');
        expect(svg).not.toContain('var(');
    });
});
