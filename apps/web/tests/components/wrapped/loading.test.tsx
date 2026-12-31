import { expect, test } from 'bun:test';

import { WrappedCard } from '#/components/home/WrappedCard';
import { WrappedError, WrappedLoading } from '#/components/wrapped/WrappedLoading';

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

test('o loading mostra o ano, o endereço e a barra recortada de progresso', () => {
    const html = renderWithRouter(<WrappedLoading year={2026} />);

    expect(html).toContain('aria-label="Preparando seu Wrapped 2026"');
    expect(html).toContain('followw.app/wrapped');
    expect(html).toContain('bg-wrapped-cover-progress');
    expect(html).toContain('wrapped-tape');
    expect(html.match(/class="wrapped-cover-digit"/g)).toHaveLength(4);
    expect(html).not.toContain('Relembre os números');
    expect(html).toContain('Seu ano na UnB');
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

test('o progresso e as atividades ocupam uma única mensagem de carregamento', () => {
    const html = renderWithRouter(
        <WrappedLoading year={2026} progress={{ synced: 4, total: 9, grades_synced: false }} />
    );

    expect(html.match(/<output\b/g)).toHaveLength(1);
    expect(html).toContain('4 de 9 turmas sincronizadas');
    expect(html).not.toContain('Contando suas presenças');
});

test('explica a pausa das menções sem oferecer nova tentativa', () => {
    const html = renderWithRouter(<WrappedError processing />);
    expect(html).toContain('Matrículas em processamento');
    expect(html).not.toContain('Tentar de novo');
});

test('mostra o aviso de erro antes do botão de tentar de novo', () => {
    const html = renderWithRouter(<WrappedError />);
    expect(html).toMatch(
        /Estamos com problemas para carregar sua retrospectiva.*<button[^>]*>Tentar de novo</
    );
});
