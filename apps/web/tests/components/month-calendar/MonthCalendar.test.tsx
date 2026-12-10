import { expect, test } from 'bun:test';

import { MonthCalendar } from '#/components/MonthCalendar';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const renderCalendar = (initialMonth = new Date(2026, 9, 1)) =>
    dom.testing.render(
        <MonthCalendar
            initialMonth={initialMonth}
            startMonth={new Date(2026, 7, 1)}
            endMonth={new Date(2026, 11, 1)}
            showOutsideDays={false}
        />
    );

const panels = (container: HTMLElement) => container.querySelectorAll('[data-calendar-month]');
const grid = (view: ReturnType<typeof renderCalendar>) =>
    view.getByRole('grid').getAttribute('aria-label');

test('navega entre os meses dentro do intervalo', async () => {
    const view = renderCalendar();
    const previous = view.getByRole('button', { name: 'Ir para o mês anterior' });
    const next = view.getByRole('button', { name: 'Ir para o próximo mês' });

    dom.testing.fireEvent.click(previous);
    await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
    expect(view.getByRole('status').textContent).toBe('setembro de 2026');
    expect(grid(view)).toBe('setembro 2026');

    dom.testing.fireEvent.click(previous);
    await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
    expect(previous.hasAttribute('disabled')).toBe(true);
    expect(grid(view)).toBe('agosto 2026');

    for (let step = 0; step < 4; step++) dom.testing.fireEvent.click(next);
    await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
    expect(next.hasAttribute('disabled')).toBe(true);
    expect(grid(view)).toBe('dezembro 2026');
});

test('troca de mês sem animação ao reduzir o movimento', () => {
    const original = window.matchMedia;
    window.matchMedia = (query: string) => {
        const media = original.call(window, query);
        if (query === '(prefers-reduced-motion: reduce)')
            Object.defineProperty(media, 'matches', { get: () => true });
        return media;
    };
    try {
        const view = renderCalendar();
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o mês anterior' }));
        expect(panels(view.container)).toHaveLength(1);
        expect(grid(view)).toBe('setembro 2026');
    } finally {
        window.matchMedia = original;
    }
});

test('pinta os feriados de vermelho', () => {
    const view = renderCalendar(new Date(2026, 11, 1));
    const cell = (day: string) => view.container.querySelector(`td[data-day="${day}"]`);
    expect(cell('2026-12-25')?.classList.contains('*:text-destructive')).toBe(true);
    expect(cell('2026-12-24')?.classList.contains('*:text-destructive')).toBe(false);
});

test('mantém o foco no dia de destino ao navegar com as setas entre meses', async () => {
    const view = dom.testing.render(
        <MonthCalendar
            mode="single"
            initialMonth={new Date(2026, 9, 1)}
            startMonth={new Date(2026, 7, 1)}
            endMonth={new Date(2026, 11, 1)}
            showOutsideDays={false}
        />
    );
    const lastDay = view.getByRole('button', { name: /31 de outubro/i });
    dom.testing.act(() => lastDay.focus());
    dom.testing.fireEvent.keyDown(lastDay, { key: 'ArrowRight' });
    await dom.testing.waitFor(() =>
        expect(document.activeElement).toBe(view.getByRole('button', { name: /\b1 de novembro/i }))
    );
    dom.testing.fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    await dom.testing.waitFor(() =>
        expect(document.activeElement).toBe(view.getByRole('button', { name: /31 de outubro/i }))
    );
});
