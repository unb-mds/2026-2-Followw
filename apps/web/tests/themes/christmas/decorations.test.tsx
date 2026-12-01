import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { Garland } from '#/themes/christmas/Garland';
import { Snowfall } from '#/themes/christmas/Snowfall';

describe('decoração de natal', () => {
    test('a neve é decorativa, ignora cliques e some com movimento reduzido', () => {
        const markup = renderToStaticMarkup(<Snowfall />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('motion-reduce:hidden');
    });

    test('a neve renderiza o mesmo HTML sempre, sem diferença entre SSR e cliente', () => {
        expect(renderToStaticMarkup(<Snowfall />)).toBe(renderToStaticMarkup(<Snowfall />));
    });

    test('o fio de luzes é decorativo, ignora cliques e pisca', () => {
        const markup = renderToStaticMarkup(<Garland />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('garland-twinkle');
    });
});
