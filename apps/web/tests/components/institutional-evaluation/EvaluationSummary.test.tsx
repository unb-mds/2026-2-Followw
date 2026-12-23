import { expect, test } from 'bun:test';

import { setupEvaluationTest } from './helpers';

const { dom, render, rate, toggleNotApplicable } = setupEvaluationTest();

async function openSummary() {
    const run = await render();
    const { page } = run;
    rate(page, 'Pergunta 1', 9);
    toggleNotApplicable(page, 'Pergunta 2');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Próximo docente' }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ver resumo da avaliação' }));
    return run;
}

test('docentes começam recolhidos e mostram a contagem de respostas', async () => {
    const { page } = await openSummary();
    const trigger = page.getByRole('button', { name: /Ana.*Algoritmos.*2\/9/ });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(page.queryByText('Editar respostas')).toBeNull();
});

test('abrir um docente lista cada resposta em um card compacto', async () => {
    const { page } = await openSummary();
    const trigger = page.getByRole('button', { name: /Ana.*Algoritmos.*2\/9/ });
    dom.testing.fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = dom.testing
        .within(page.getByRole('region', { name: /Ana/ }))
        .getAllByRole('listitem');
    expect(items).toHaveLength(9);
    expect(items[0].textContent).toContain('Pergunta 1');
    expect(items[0].textContent).toContain('9');
    expect(items[1].textContent).toContain('N/A');
    expect(items[2].textContent).toContain('Sem resposta');
});

test('mais de um docente pode ficar aberto ao mesmo tempo', async () => {
    const { page } = await openSummary();
    const ana = page.getByRole('button', { name: /Ana.*Algoritmos/ });
    const bia = page.getByRole('button', { name: /Bia.*Estruturas de Dados/ });
    dom.testing.fireEvent.click(ana);
    dom.testing.fireEvent.click(bia);
    expect(ana.getAttribute('aria-expanded')).toBe('true');
    expect(bia.getAttribute('aria-expanded')).toBe('true');
});

test('editar respostas volta ao docente escolhido com as respostas preservadas', async () => {
    const { page, writes } = await openSummary();
    dom.testing.fireEvent.click(page.getByRole('button', { name: /Ana.*Algoritmos/ }));
    dom.testing.fireEvent.click(page.getByRole('button', { name: /Editar respostas: Algoritmos/ }));
    expect(page.getByRole('heading', { name: 'Ana' })).toBeTruthy();
    expect(page.getByRole('slider', { name: 'Pergunta 1' }).getAttribute('aria-valuetext')).toBe(
        'Nota 9 de 10'
    );
    expect(writes).toEqual([]);
});
