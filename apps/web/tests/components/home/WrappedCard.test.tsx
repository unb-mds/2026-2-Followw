import { expect, test } from 'bun:test';

import { WrappedCard } from '#/components/home/WrappedCard';

import { renderWithRouter } from '../../helpers/router';

test('leva ao Wrapped do ano com a chamada e o botão Iniciar, sem a logo', () => {
    const html = renderWithRouter(<WrappedCard year={2026} />);

    expect(html).toContain('href="/wrapped"');
    expect(html).toContain('aria-label="Ver meu Wrapped 2026"');
    expect(html).toContain('Seu Wrapped 2026 já tá te esperando.');
    expect(html).not.toContain('text-wrapped-cyan');
    expect(html).toContain('Relembre os números que marcaram suas aulas no campus');
    expect(html).toContain('Iniciar');
    expect(html).not.toContain('alt="Logo Followw"');
});

test('não mostra as perguntas de curiosidade', () => {
    const html = renderWithRouter(<WrappedCard year={2026} />);

    expect(html).not.toContain('???');
});

test('mostra o leque de personalidades com a carta prata misteriosa', () => {
    const html = renderWithRouter(<WrappedCard year={2026} />);

    expect(html).toContain('data-material="cobalt"');
    expect(html).toContain('data-material="diamond"');
    expect(html).toContain('data-material="silver"');
    expect(html).toContain('A sua');
});
