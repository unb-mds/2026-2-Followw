import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { Garland } from '#/components/christmas/Garland';
import { Snowfall } from '#/components/christmas/Snowfall';

describe('decoração de natal', () => {
    test('a neve é decorativa, ignora cliques e some no tema escuro e com movimento reduzido', () => {
        const markup = renderToStaticMarkup(<Snowfall />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('dark:hidden');
        expect(markup).toContain('motion-reduce:hidden');
    });

    test('a neve renderiza o mesmo HTML sempre, sem diferença entre SSR e cliente', () => {
        expect(renderToStaticMarkup(<Snowfall />)).toBe(renderToStaticMarkup(<Snowfall />));
    });

    test('o fio de luzes é decorativo e some no tema escuro', () => {
        const markup = renderToStaticMarkup(<Garland />);

        expect(markup).toContain('aria-hidden="true"');
        expect(markup).toContain('pointer-events-none');
        expect(markup).toContain('dark:hidden');
        expect(markup).toContain('garland-twinkle');
    });
});
