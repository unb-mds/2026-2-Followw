import { expect, test } from 'bun:test';

import { WrappedCard } from '#/components/home/WrappedCard';

import { renderWithRouter } from '../../helpers/router';

test('leva ao Wrapped do ano com o ano em destaque', () => {
    const html = renderWithRouter(<WrappedCard year={2026} />);

    expect(html).toContain('href="/wrapped"');
    expect(html).toContain('aria-label="Ver meu Wrapped 2026"');
    expect(html).toContain('Relembre os números que marcaram suas aulas no campus');
});

test('desenha cada dígito do ano em SVG, sem depender de fontes', () => {
    const html = renderWithRouter(<WrappedCard year={2026} />);

    expect(html.match(/<svg viewBox=/g)).toHaveLength(4);
});
