import { previewPersona } from '@followw/core/lib/wrapped.ts';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { PERSONAS, PersonaIcon, personaSvg } from '#/components/wrapped/PersonaArt';
import { PersonaCard } from '#/components/wrapped/PersonaCard';

test('o card usa o símbolo preto com estrelas brancas', () => {
    for (const persona of PERSONAS) {
        const svg = personaSvg(persona);
        expect(svg).toContain('fill="black" mask="url(#symbol)"');
        expect(svg).toContain('<path fill="white" d="M');
        const markup = renderToStaticMarkup(<PersonaIcon persona={persona} />);
        expect(markup).toContain(encodeURIComponent(svg));
    }
});

test('o ícone no resumo preserva o desenho com traço branco e dimensões quadradas', () => {
    const svg = personaSvg('foguete', 'white');
    expect(svg).toContain('width="120" height="120" viewBox="0 0 120 120"');
    expect(svg).toContain('fill="white" mask="url(#symbol)"');
    const markup = renderToStaticMarkup(<PersonaIcon persona="foguete" ink="white" />);
    expect(markup).toContain(encodeURIComponent(svg));
});

test('as duas pontas do ímã usam o mesmo contorno', () => {
    const svg = personaSvg('social');
    const poles = svg.match(/M42 27(.*?) M77 62([^"]*)/);

    expect(poles?.[1]).toBeDefined();
    expect(poles?.[1]).toBe(poles?.[2]);
});

test('o fundo do Foguete é uma imagem do próprio card em ambos os tamanhos', () => {
    const card = previewPersona('foguete');
    for (const compact of [false, true]) {
        const markup = renderToStaticMarkup(
            <PersonaCard card={card} year={2026} compact={compact} />
        );
        expect(markup).toMatch(/<img[^>]*src="[^"]*wrapped-ruby-flame\.webp"/);
        expect(markup).toContain('object-fill');
    }
});
