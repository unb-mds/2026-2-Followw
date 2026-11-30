import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { Meter } from '#/components/ListCard';

describe('Meter', () => {
    test('mostra o percentual no padrão brasileiro e o detalhe', () => {
        const markup = renderToStaticMarkup(
            <Meter label="Integralização" value={62.5} detail="10h de 16h" />
        );
        expect(markup).toContain('Integralização');
        expect(markup).toContain('62,5%');
        expect(markup).toContain('10h de 16h');
    });

    test('limita a barra entre 0 e 100 sem alterar o valor exibido', () => {
        const markup = renderToStaticMarkup(<Meter label="Presença" value={120} />);
        expect(markup).toContain('120%');
        expect(markup).toContain('aria-valuenow="100"');
    });
});
