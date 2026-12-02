import type { Lesson } from '@followw/core/queries/classrooms.ts';

import { expect, test } from 'bun:test';

import { LessonCalendar } from '#/components/classroom/LessonCalendar';

import { desktopBrowser } from '../../helpers/desktop';
import { useDom } from '../../helpers/dom';

const dom = useDom();
const lessons: Lesson[] = ['2026-08-01', '2026-09-01', '2026-10-01'].map((date) => ({
    id: date,
    occurred_on: date,
    start_time: '08:00',
    end_time: null,
    status: 'nao_registrada',
    absences: 0,
    marked: false
}));

const renderCalendar = () =>
    dom.testing.render(<LessonCalendar lessons={lessons} onMark={() => {}} pending={false} />);

const panels = (container: HTMLElement) => container.querySelectorAll('[data-calendar-position]');

test('gira pelos meses no desktop com prévias sem título e sem interação', async () => {
    const browser = desktopBrowser(() => 1440);
    try {
        const view = renderCalendar();
        const previous = view.getByRole('button', { name: 'Ir para o mês anterior' });
        const next = view.getByRole('button', { name: 'Ir para o próximo mês' });
        expect(next.hasAttribute('disabled')).toBe(true);

        dom.testing.fireEvent.click(previous);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(3));
        expect(view.getByRole('status').textContent).toContain('setembro de 2026');
        expect(view.getAllByRole('grid')).toHaveLength(1);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('setembro 2026');
        expect(view.getAllByRole('navigation')).toHaveLength(1);

        for (const panel of panels(view.container)) {
            if (panel.getAttribute('data-calendar-position') === 'current') continue;
            expect(panel.getAttribute('aria-hidden')).toBe('true');
            expect(panel.hasAttribute('inert')).toBe(true);
            expect(panel.querySelector('.rdp-month_caption')).toBeNull();
        }
        expect(view.getAllByRole('button', { name: /Marcar aulas/ })).toHaveLength(1);

        dom.testing.fireEvent.click(previous);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(2));
        expect(previous.hasAttribute('disabled')).toBe(true);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('agosto 2026');

        dom.testing.fireEvent.click(next);
        dom.testing.fireEvent.click(next);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(2));
        expect(next.hasAttribute('disabled')).toBe(true);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('outubro 2026');
    } finally {
        browser.restore();
    }
});

test('mantém apenas o mês central no mobile e remove as prévias ao redimensionar', async () => {
    let width = 375;
    const browser = desktopBrowser(() => width);
    try {
        const view = renderCalendar();
        expect(panels(view.container)).toHaveLength(1);
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Ir para o mês anterior' }));
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('setembro 2026');
        expect(panels(view.container)).toHaveLength(1);

        dom.testing.act(() => {
            width = 1440;
            browser.resize();
        });
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(3));
        dom.testing.act(() => {
            width = 375;
            browser.resize();
        });
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('setembro 2026');
    } finally {
        browser.restore();
    }
});

test('desativa as prévias sem perder o mês quando o usuário reduz o movimento', async () => {
    const browser = desktopBrowser(() => 1440);
    const desktopMatchMedia = window.matchMedia;
    let reduced = false;
    const preference = desktopMatchMedia.call(window, '(prefers-reduced-motion: reduce)');
    Object.defineProperty(preference, 'matches', { get: () => reduced });
    window.matchMedia = (query: string) =>
        query === preference.media ? preference : desktopMatchMedia.call(window, query);

    try {
        const view = renderCalendar();
        const previous = view.getByRole('button', { name: 'Ir para o mês anterior' });
        dom.testing.fireEvent.click(previous);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(3));

        dom.testing.act(() => {
            reduced = true;
            preference.dispatchEvent(new Event('change'));
        });
        expect(panels(view.container)).toHaveLength(1);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('setembro 2026');

        dom.testing.fireEvent.click(previous);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('agosto 2026');
    } finally {
        browser.restore();
    }
});
