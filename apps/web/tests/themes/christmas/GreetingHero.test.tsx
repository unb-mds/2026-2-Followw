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

test('exibe o boneco de neve apoiado na superfície branca do cartão', () => {
    const markup = renderWithRouter(<GreetingHero name="Eliabe" summary="Nenhuma aula hoje." />);

    expect(markup).toMatch(/viewBox="0 0 110 150"[^>]*class="[^"]*bottom-4 h-40/);
    expect(markup).not.toContain('viewBox="0 0 60 96"');
    expect(markup).not.toContain('viewBox="0 0 100 100"');
});

test('espalha os flocos apenas na faixa superior do cartão', () => {
    const markup = renderWithRouter(<GreetingHero name="Eliabe" summary="Nenhuma aula hoje." />);

    expect(markup).toContain('class="absolute inset-x-0 top-0 h-25 overflow-hidden"');
    expect(markup.match(/lucide-snowflake/g)).toHaveLength(9);
});
