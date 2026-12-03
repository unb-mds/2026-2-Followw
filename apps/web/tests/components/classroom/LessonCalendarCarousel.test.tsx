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

test('navega pelos meses no desktop sem prévias laterais', async () => {
    const browser = desktopBrowser(() => 1440);
    try {
        const view = renderCalendar();
        const previous = view.getByRole('button', { name: 'Ir para o mês anterior' });
        const next = view.getByRole('button', { name: 'Ir para o próximo mês' });
        expect(next.hasAttribute('disabled')).toBe(true);
        expect(panels(view.container)).toHaveLength(1);

        dom.testing.fireEvent.click(previous);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
        expect(view.getByRole('status').textContent).toContain('setembro de 2026');
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('setembro 2026');
        expect(view.getAllByRole('button', { name: /Marcar aulas/ })).toHaveLength(1);

        dom.testing.fireEvent.click(previous);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
        expect(previous.hasAttribute('disabled')).toBe(true);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('agosto 2026');

        dom.testing.fireEvent.click(next);
        dom.testing.fireEvent.click(next);
        await dom.testing.waitFor(() => expect(panels(view.container)).toHaveLength(1));
        expect(next.hasAttribute('disabled')).toBe(true);
        expect(view.getByRole('grid').getAttribute('aria-label')).toBe('outubro 2026');
    } finally {
        browser.restore();
    }
});

test('mantém o mês ao reduzir o movimento', () => {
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
