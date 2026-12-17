import { expect, test } from 'bun:test';

import { WrappedCard } from '#/components/home/WrappedCard';
import { WrappedLoading } from '#/components/wrapped/WrappedLoading';

import { renderWithRouter } from '../../helpers/router';

const names = (html: string) =>
    [...html.matchAll(/view-transition-name:wrapped-(\w+)/g)].map((match) => match[1]);

test('a tela de loading reaproveita os nomes do card para o card crescer até ela', () => {
    const card = names(renderWithRouter(<WrappedCard year={2026} />));
    const loading = names(renderWithRouter(<WrappedLoading year={2026} />));

    for (const part of ['card', 'year', 'title', 'subtitle']) {
        expect(card).toContain(part);
        expect(loading).toContain(part);
    }
});

test('o botão do card some na transição em vez de esticar', () => {
    const card = names(renderWithRouter(<WrappedCard year={2026} />));
    const loading = names(renderWithRouter(<WrappedLoading year={2026} />));

    expect(card).toContain('cta');
    expect(loading).not.toContain('cta');
});

test('cada nome de transição aparece uma única vez por tela', () => {
    for (const html of [
        renderWithRouter(<WrappedCard year={2026} />),
        renderWithRouter(<WrappedLoading year={2026} />)
    ])
        expect(new Set(names(html)).size).toBe(names(html).length);
});

test('o loading tem o botão de voltar para a home', () => {
    const html = renderWithRouter(<WrappedLoading year={2026} />);

    expect(html).toMatch(
        /<a [^>]*href="\/"[^>]*aria-label="Voltar"|<a [^>]*aria-label="Voltar"[^>]*href="\/"/
    );
});

test('o loading mostra o ano e a barra branca de progresso', () => {
    const html = renderWithRouter(<WrappedLoading year={2026} />);

    expect(html).toContain('aria-label="Preparando seu Wrapped 2026"');
    expect(html).toContain('bg-white');
    expect(html).toContain('Seu ano na UnB virou história');
});
