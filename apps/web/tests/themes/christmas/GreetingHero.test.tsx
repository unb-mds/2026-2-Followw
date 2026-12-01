import { expect, test } from 'bun:test';

import { GreetingHero } from '#/themes/christmas/GreetingHero';

import { renderWithRouter } from '../../helpers/router';

test('saúda pelo primeiro nome e resume o dia', () => {
    const markup = renderWithRouter(<GreetingHero name="Eliabe" summary="Nenhuma aula hoje." />);

    expect(markup).toContain('Olá, Eliabe!');
    expect(markup).toContain('Nenhuma aula hoje.');
});

test('leva às turmas pelo botão do banner', () => {
    const markup = renderWithRouter(<GreetingHero name="Eliabe" summary="Nenhuma aula hoje." />);

    expect(markup).toMatch(/<a [^>]*href="\/turmas"[^>]*>[^]*Minhas turmas/);
});
