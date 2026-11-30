import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, test } from 'bun:test';

import { setupEvaluationTest } from './helpers';

const { dom, render, rate } = setupEvaluationTest();

test('remove apenas a numeração inicial do enunciado e preserva as opções e campos da origem', async () => {
    const data = questionnaire();
    data.targets[0].questions[0].prompt = '1.1.1. O conteúdo foi relevante?';
    data.targets[0].questions[1].prompt = '2) O plano de ensino foi apresentado?';
    data.targets[0].questions[2].prompt = '2026 foi o ano desta disciplina?';
    const { page, writes } = await render(data);
    expect(page.queryByText('1.1.1. O conteúdo foi relevante?')).toBeNull();
    expect(page.queryByText('2) O plano de ensino foi apresentado?')).toBeNull();
    expect(page.getByText('O conteúdo foi relevante?')).toBeTruthy();
    expect(page.getByText('O plano de ensino foi apresentado?')).toBeTruthy();
    expect(page.getByText('2026 foi o ano desta disciplina?')).toBeTruthy();
    rate(page, 'O conteúdo foi relevante?', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await page.findByText('Rascunho salvo no SIGAA');
    expect(writes[0]?.body.answers).toEqual({ p_Ana_0: '10' });
});

test('mostra o índice de cada pergunta com dois dígitos', async () => {
    const { page } = await render();
    expect(page.getByText('01')).toBeTruthy();
    expect(page.getByText('09')).toBeTruthy();
});

test('escolher o rosto marca a menor nota da faixa e oferece as demais', async () => {
    const { page } = await render();
    expect(page.queryByText('Qual nota?')).toBeNull();
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Ótimo: Pergunta 1' }));
    expect(page.getByLabelText('Resposta: Pergunta 1').textContent).toBe('Nota 9');
    expect(page.getByText('Qual nota?')).toBeTruthy();
    expect(
        page.getByRole('button', { name: 'Nota 9: Pergunta 1' }).getAttribute('aria-pressed')
    ).toBe('true');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Nota 10: Pergunta 1' }));
    expect(page.getByLabelText('Resposta: Pergunta 1').textContent).toBe('Nota 10');
    expect(
        page.getByRole('button', { name: 'Ótimo: Pergunta 1' }).getAttribute('aria-pressed')
    ).toBe('true');
    expect(
        page.getByRole('button', { name: 'Nota 9: Pergunta 1' }).getAttribute('aria-pressed')
    ).toBe('false');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
});

test('cada rosto cobre uma faixa da escala de 0 a 10', async () => {
    const { page } = await render();
    const faixas = {
        Péssimo: [0, 1, 2],
        Ruim: [3, 4],
        Regular: [5, 6],
        Bom: [7, 8],
        Ótimo: [9, 10]
    };
    for (const [rosto, notas] of Object.entries(faixas)) {
        dom.testing.fireEvent.click(page.getByRole('button', { name: `${rosto}: Pergunta 1` }));
        for (const nota of notas) {
            dom.testing.fireEvent.click(
                page.getByRole('button', { name: `Nota ${nota}: Pergunta 1` })
            );
            expect(
                page
                    .getByRole('button', { name: `${rosto}: Pergunta 1` })
                    .getAttribute('aria-pressed')
            ).toBe('true');
        }
    }
});

test('clicar de novo no rosto selecionado desmarca a resposta', async () => {
    const { page } = await render();
    const rosto = page.getByRole('button', { name: 'Bom: Pergunta 1' });
    dom.testing.fireEvent.click(rosto);
    dom.testing.fireEvent.click(rosto);
    expect(page.getByLabelText('Resposta: Pergunta 1').textContent).toBe('Sem resposta');
    expect(page.queryByText('Qual nota?')).toBeNull();
});

test('N/A e limpar mantêm os estados distintos e escondem as notas', async () => {
    const { page } = await render();
    rate(page, 'Pergunta 1', 7);
    const na = page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 1' });
    dom.testing.fireEvent.click(na);
    expect(na.getAttribute('aria-pressed')).toBe('true');
    expect(page.getByLabelText('Resposta: Pergunta 1').textContent).toBe('N/A');
    expect(page.queryByText('Qual nota?')).toBeNull();
    expect(page.getByRole('button', { name: 'Bom: Pergunta 1' }).getAttribute('aria-pressed')).toBe(
        'false'
    );
    dom.testing.fireEvent.click(na);
    expect(na.getAttribute('aria-pressed')).toBe('false');
    rate(page, 'Pergunta 1', 3);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' }));
    expect(page.getByLabelText('Resposta: Pergunta 1').textContent).toBe('Sem resposta');
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
});
