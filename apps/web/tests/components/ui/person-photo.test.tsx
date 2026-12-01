import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { PersonPhoto } from '#/components/ui/person-photo';

describe('PersonPhoto', () => {
    test('mostra a foto quando há uma', () => {
        const markup = renderToStaticMarkup(<PersonPhoto src="https://foto" />);

        expect(markup).toContain('src="https://foto"');
    });

    test('mostra o avatar quando não há foto', () => {
        const markup = renderToStaticMarkup(<PersonPhoto src={null} />);

        expect(markup).not.toContain('<img');
        expect(markup).toContain('aria-hidden="true"');
    });
});
