import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, test } from 'bun:test';

import { setupEvaluationTest, sliderControl } from './helpers';

const { dom, render, rate, toggleNotApplicable, saved } = setupEvaluationTest();

const valuetext = (page: Awaited<ReturnType<typeof render>>['page'], prompt = 'Pergunta 1') =>
    page.getByRole('slider', { name: prompt }).getAttribute('aria-valuetext');

test('remove apenas a numeração inicial do enunciado e preserva as opções e campos da origem', async () => {
    const data = questionnaire();
    data.targets[0].questions[0].prompt = '1.1.1. O conteúdo foi relevante?';
    data.targets[0].questions[1].prompt = '2) O plano de ensino foi apresentado?';
    data.targets[0].questions[2].prompt = '2026 foi o ano desta disciplina?';
    const { page, writes } = await render(data);
    expect(page.queryByText('1.1.1. O conteúdo foi relevante?')).toBeNull();
    expect(page.queryByText('2) O plano de ensino foi apresentado?')).toBeNull();
    expect(page.getByRole('slider', { name: 'O conteúdo foi relevante?' })).toBeTruthy();
    expect(page.getByRole('slider', { name: 'O plano de ensino foi apresentado?' })).toBeTruthy();
    expect(page.getByRole('slider', { name: '2026 foi o ano desta disciplina?' })).toBeTruthy();
    rate(page, 'O conteúdo foi relevante?', 10);
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await saved();
    expect(writes[0]?.body.answers).toEqual({ p_Ana_0: '10' });
});

test('troca "A professora / O professor" e "da professora / do professor" por "docente" no enunciado', async () => {
    const data = questionnaire();
    data.targets[0].questions[0].prompt =
        'A professora / O professor ministrou conteúdos relevantes nesse componente curricular';
    data.targets[0].questions[1].prompt = 'O plano da professora / do professor foi apresentado?';
    const { page } = await render(data);
    expect(page.queryByText(/professora \/ O?o? ?professor/i)).toBeNull();
    expect(page.getByRole('slider', { name: 'O plano do docente foi apresentado?' })).toBeTruthy();
    expect(
        page.getByRole('slider', {
            name: 'O docente ministrou conteúdos relevantes nesse componente curricular'
        })
    ).toBeTruthy();
});

test('mostra o número da pergunta e as legendas nas pontas da escala', async () => {
    const { page } = await render();
    expect(page.getAllByText('Discordo totalmente')).toHaveLength(9);
    expect(page.getAllByText('Concordo totalmente')).toHaveLength(9);
    expect(page.getByText('1', { selector: 'span' })).toBeTruthy();
    expect(page.getByText('9', { selector: 'span' })).toBeTruthy();
});

test('a nota escolhida aparece à direita do slider e a escala tem um ponto por step', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const root = slider.closest('[data-slot="slider"]');
    expect(root?.querySelectorAll('[data-slot="slider-mark"]')).toHaveLength(11);
    const note = root?.parentElement?.parentElement?.lastElementChild;
    expect(note?.textContent).toBe('–');
    rate(page, 'Pergunta 1', 7);
    expect(note?.textContent).toBe('7');
    expect(valuetext(page)).toBe('Nota 7 de 10');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
});

test('N/A desabilita o slider e devolve a nota anterior ao desmarcar', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    rate(page, 'Pergunta 1', 4);
    const na = page.getByRole('checkbox', { name: 'Não se aplica: Pergunta 1' });
    toggleNotApplicable(page, 'Pergunta 1');
    expect(na.getAttribute('aria-checked')).toBe('true');
    expect(valuetext(page)).toBe('Não se aplica');
    expect(slider.hasAttribute('disabled')).toBe(true);
    expect(slider.getAttribute('aria-valuenow') ?? slider.getAttribute('value')).toBe('4');
    toggleNotApplicable(page, 'Pergunta 1');
    expect(na.getAttribute('aria-checked')).toBe('false');
    expect(slider.hasAttribute('disabled')).toBe(false);
    expect(valuetext(page)).toBe('Nota 4 de 10');
});

test('N/A sem nota anterior volta a ficar sem resposta ao desmarcar', async () => {
    const { page } = await render();
    toggleNotApplicable(page, 'Pergunta 1');
    toggleNotApplicable(page, 'Pergunta 1');
    expect(valuetext(page)).toBe('Sem resposta');
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
});

test('limpar apaga a resposta e também a nota guardada antes do N/A', async () => {
    const { page } = await render();
    rate(page, 'Pergunta 1', 6);
    toggleNotApplicable(page, 'Pergunta 1');
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' }));
    expect(valuetext(page)).toBe('Sem resposta');
    expect(page.queryByRole('button', { name: 'Limpar resposta: Pergunta 1' })).toBeNull();
    toggleNotApplicable(page, 'Pergunta 1');
    toggleNotApplicable(page, 'Pergunta 1');
    expect(valuetext(page)).toBe('Sem resposta');
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
});

test('um clique explícito no zero responde a pergunta vazia e é ignorado com N/A marcado', async () => {
    const { page } = await render();
    const control = sliderControl(page.getByRole('slider', { name: 'Pergunta 1' }));
    dom.testing.fireEvent.pointerDown(control, { button: 0, clientX: 0, pointerId: 1 });
    dom.testing.fireEvent.pointerCancel(document, { clientX: 0, pointerId: 1 });
    expect(valuetext(page)).toBe('Sem resposta');
    dom.testing.fireEvent.pointerDown(control, { button: 0, clientX: 0, pointerId: 2 });
    dom.testing.fireEvent.pointerUp(document, { clientX: 0, pointerId: 2 });
    dom.testing.fireEvent.click(control, { detail: 1 });
    expect(valuetext(page)).toBe('Nota 0 de 10');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    toggleNotApplicable(page, 'Pergunta 1');
    dom.testing.fireEvent.click(control, { detail: 1 });
    expect(valuetext(page)).toBe('Não se aplica');
});
