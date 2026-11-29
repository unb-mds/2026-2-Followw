import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { expect, jest, test } from 'bun:test';

import { setupEvaluationTest, sliderControl } from './helpers';

const { dom, render } = setupEvaluationTest();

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
    dom.testing.fireEvent.keyDown(page.getByRole('slider', { name: 'O conteúdo foi relevante?' }), {
        key: 'End'
    });
    dom.testing.fireEvent.click(page.getByRole('button', { name: 'Salvar rascunho' }));
    await page.findByText('Rascunho salvo no SIGAA');
    expect(writes[0]?.body.answers).toEqual({ p_Ana_0: '10' });
});

test('número acompanha o ajuste e desaparece 1,2 segundo depois de soltar sem apagar a nota', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const control = sliderControl(slider);
    const bubble = () => control.querySelector('[data-slot="slider-value-bubble"]');
    expect(bubble()).toBeNull();
    jest.useFakeTimers();
    try {
        dom.testing.fireEvent.pointerDown(control, {
            button: 0,
            clientX: 0,
            pointerId: 1,
            pointerType: 'mouse'
        });
        expect(bubble()?.textContent).toBe('0');
        dom.testing.fireEvent.pointerMove(document, {
            buttons: 1,
            clientX: 60,
            pointerId: 1,
            pointerType: 'mouse'
        });
        expect(bubble()?.textContent).toBe('6');
        await dom.testing.act(() => jest.advanceTimersByTime(2000));
        expect(bubble()?.textContent).toBe('6');
        dom.testing.fireEvent.pointerUp(document, {
            clientX: 60,
            pointerId: 1,
            pointerType: 'mouse'
        });
        await dom.testing.act(() => jest.advanceTimersByTime(1199));
        expect(bubble()?.textContent).toBe('6');
        await dom.testing.act(() => jest.advanceTimersByTime(1));
        expect(bubble()).toBeNull();
        expect(slider.getAttribute('aria-valuetext')).toBe('Nota 6 de 10');
        expect(page.getByText('1 de 27 respostas')).toBeTruthy();
        dom.testing.fireEvent.keyDown(slider, { key: 'ArrowRight' });
        expect(bubble()?.textContent).toBe('7');
        await dom.testing.act(() => jest.advanceTimersByTime(800));
        dom.testing.fireEvent.keyDown(slider, { key: 'ArrowRight' });
        await dom.testing.act(() => jest.advanceTimersByTime(400));
        expect(bubble()?.textContent).toBe('8');
        await dom.testing.act(() => jest.advanceTimersByTime(800));
        expect(bubble()).toBeNull();
    } finally {
        await dom.testing.act(() => jest.runOnlyPendingTimers());
        jest.useRealTimers();
    }
});

test('limpar ou marcar N/A fecha o número temporário e mantém os estados distintos', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const control = sliderControl(slider);
    dom.testing.fireEvent.keyDown(slider, { key: 'End' });
    expect(control.querySelector('[data-slot="slider-value-bubble"]')).toBeTruthy();
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(
            page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 1' })
        );
    });
    expect(control.querySelector('[data-slot="slider-value-bubble"]')).toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toBe('Não se aplica');
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(
            page.getByRole('button', { name: 'Limpar resposta: Pergunta 1' })
        );
    });
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem resposta');
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
});

test('um clique explícito no zero responde a pergunta vazia ou N/A sem confundir com cancelamento', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const control = sliderControl(slider);
    dom.testing.fireEvent.pointerDown(control, { button: 0, clientX: 0, pointerId: 1 });
    dom.testing.fireEvent.pointerCancel(document, { clientX: 0, pointerId: 1 });
    expect(slider.getAttribute('aria-valuetext')).toBe('Sem resposta');
    dom.testing.fireEvent.pointerDown(control, { button: 2, clientX: 0 });
    dom.testing.fireEvent.pointerUp(document, { clientX: 0 });
    expect(page.getByText('0 de 27 respostas')).toBeTruthy();
    dom.testing.fireEvent.pointerDown(control, { button: 0, clientX: 0, pointerId: 2 });
    dom.testing.fireEvent.pointerUp(document, { clientX: 0, pointerId: 2 });
    dom.testing.fireEvent.click(control, { detail: 1 });
    expect(slider.getAttribute('aria-valuetext')).toBe('Nota 0 de 10');
    expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(
            page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 1' })
        );
    });
    dom.testing.fireEvent.click(control, { detail: 1 });
    expect(slider.getAttribute('aria-valuetext')).toBe('Nota 0 de 10');
});

test.each(['touchEnd', 'touchCancel'] as const)(
    'toque continua após pointercancel e o número fecha depois de %s',
    async (ending) => {
        const { page } = await render();
        const slider = page.getByRole('slider', { name: 'Pergunta 1' });
        const control = sliderControl(slider);
        const bubble = () => control.querySelector('[data-slot="slider-value-bubble"]');
        jest.useFakeTimers();
        try {
            dom.testing.fireEvent.pointerDown(control, {
                button: 0,
                clientX: 0,
                pointerId: 1,
                pointerType: 'touch'
            });
            dom.testing.fireEvent.touchStart(control, {
                changedTouches: [{ identifier: 1, clientX: 0, clientY: 0 }]
            });
            dom.testing.fireEvent.pointerCancel(document, { pointerId: 1, pointerType: 'touch' });
            dom.testing.fireEvent.touchMove(document, {
                changedTouches: [{ identifier: 1, clientX: 70, clientY: 0 }]
            });
            expect(bubble()?.textContent).toBe('7');
            await dom.testing.act(() => jest.advanceTimersByTime(2000));
            expect(bubble()?.textContent).toBe('7');
            dom.testing.fireEvent[ending](document, {
                changedTouches: [{ identifier: 1, clientX: 70, clientY: 0 }]
            });
            await dom.testing.act(() => jest.advanceTimersByTime(1200));
            expect(bubble()).toBeNull();
            expect(slider.getAttribute('aria-valuetext')).toBe('Nota 7 de 10');
        } finally {
            await dom.testing.act(() => jest.runOnlyPendingTimers());
            jest.useRealTimers();
        }
    }
);

test('N/A fecha o número mesmo depois de cancelar um toque no zero de uma pergunta vazia', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const control = sliderControl(slider);
    dom.testing.fireEvent.pointerDown(control, { button: 0, clientX: 0, pointerId: 1 });
    dom.testing.fireEvent.pointerCancel(document, { clientX: 0, pointerId: 1 });
    expect(control.querySelector('[data-slot="slider-value-bubble"]')).toBeTruthy();
    await dom.testing.act(async () => {
        dom.testing.fireEvent.click(
            page.getByRole('button', { name: 'N/A — Não se aplica: Pergunta 1' })
        );
    });
    expect(control.querySelector('[data-slot="slider-value-bubble"]')).toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toBe('Não se aplica');
});

test('teclas no limite da escala reabrem o número sem alterar a resposta', async () => {
    const { page } = await render();
    const slider = page.getByRole('slider', { name: 'Pergunta 1' });
    const control = sliderControl(slider);
    const bubble = () => control.querySelector('[data-slot="slider-value-bubble"]');
    jest.useFakeTimers();
    try {
        dom.testing.fireEvent.keyDown(slider, { key: 'End' });
        await dom.testing.act(() => jest.advanceTimersByTime(1200));
        expect(bubble()).toBeNull();
        dom.testing.fireEvent.keyDown(slider, { key: 'ArrowRight' });
        expect(bubble()?.textContent).toBe('10');
        await dom.testing.act(() => jest.advanceTimersByTime(1200));
        expect(bubble()).toBeNull();
        expect(slider.getAttribute('aria-valuetext')).toBe('Nota 10 de 10');
        expect(page.getByText('1 de 27 respostas')).toBeTruthy();
    } finally {
        await dom.testing.act(() => jest.runOnlyPendingTimers());
        jest.useRealTimers();
    }
});
