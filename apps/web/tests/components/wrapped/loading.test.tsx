import { expect, test } from 'bun:test';

import { WrappedCard } from '#/components/home/WrappedCard';
import { WrappedLoading } from '#/components/wrapped/WrappedLoading';

import { renderWithRouter } from '../../helpers/router';

test('o card e o loading não nomeiam elementos, para a página deslizar inteira', () => {
    for (const html of [
        renderWithRouter(<WrappedCard year={2026} />),
        renderWithRouter(<WrappedLoading year={2026} />)
    ])
        expect(html).not.toContain('view-transition-name');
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

test('o loading conta as turmas sincronizadas', () => {
    const html = renderWithRouter(
        <WrappedLoading year={2026} progress={{ synced: 3, total: 5, grades_synced: false }} />
    );

    expect(html).toContain('3 de 5 turmas sincronizadas');
    expect(html).toMatch(/<progress[^>]*max="5"[^>]*value="3"|<progress[^>]*value="3"[^>]*max="5"/);
});

test('o loading avisa quando as turmas terminaram mas faltam as menções', () => {
    const html = renderWithRouter(
        <WrappedLoading year={2026} progress={{ synced: 5, total: 5, grades_synced: false }} />
    );

    expect(html).toContain('Conferindo as menções');
});

test('o loading avisa enquanto ainda procura as turmas', () => {
    const html = renderWithRouter(<WrappedLoading year={2026} progress={null} />);

    expect(html).toContain('Procurando suas turmas');
    expect(html).not.toContain('value=');
});
