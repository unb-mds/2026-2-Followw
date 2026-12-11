import type { MarkLessons } from '@followw/core/lib/classroom-details.ts';
import type { ClassroomFrequency, Lesson } from '@followw/core/queries/classrooms.ts';

import { afterAll, beforeAll, expect, test } from 'bun:test';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';

let FrequencyContent: typeof import('#/components/classroom/FrequencyContent').FrequencyContent;
let restoreLayoutEffect: () => Promise<void>;
beforeAll(async () => {
    restoreLayoutEffect = await mockBrowserLayoutEffect();
    ({ FrequencyContent } = await import('#/components/classroom/FrequencyContent'));
});
afterAll(() => restoreLayoutEffect());

const dom = useDom();
const lesson: Lesson = {
    id: 'sem-chamada',
    occurred_on: '2026-10-08',
    start_time: null,
    end_time: null,
    status: 'nao_registrada',
    absences: 0,
    marked: false
};
const frequency: ClassroomFrequency = {
    progress: { taught: 1, total: 2, percentage: 50 },
    frequency_status: 'parcialmente_registrada',
    lessons: [lesson],
    totals: { presences: 0, absences: 0, percentage: 100, max_absences: 15, estimated: false }
};

const openMenu = async (view: ReturnType<typeof dom.testing.render>) => {
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Marcar aulas de 8 de outubro' }));
    return dom.testing.findByRole(document.body, 'menu');
};

test('marca presença, falta, cancelamento e remove marcação pelo menu do calendário', async () => {
    const calls: Parameters<MarkLessons>[] = [];
    const onMark: MarkLessons = (...args) => {
        calls.push(args);
    };
    const view = dom.testing.render(
        <FrequencyContent data={frequency} onMark={onMark} pending={false} />
    );
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Calendário' }));
    const day = () => view.getByRole('button', { name: 'Marcar aulas de 8 de outubro' });
    const bar = () => view.getByRole('progressbar', { name: 'Andamento das aulas' });

    const menu1 = await openMenu(view);
    expect(
        dom.testing.within(menu1).queryByRole('menuitem', { name: 'Remover marcação' })
    ).toBeNull();
    dom.testing.fireEvent.click(
        dom.testing.within(menu1).getByRole('menuitem', { name: 'Presença' })
    );
    expect(calls.at(-1)).toEqual([[lesson], 'presente']);
    const present = { ...lesson, status: 'presente', marked: true } satisfies Lesson;
    view.rerender(
        <FrequencyContent
            data={{ ...frequency, lessons: [present] }}
            onMark={onMark}
            pending={false}
        />
    );
    expect(day().querySelector('.bg-primary')).toBeTruthy();
    expect(bar().querySelector('.bg-primary')).toBeTruthy();

    const menu2 = await openMenu(view);
    expect(
        dom.testing
            .within(menu2)
            .getByRole('menuitem', { name: 'Presença' })
            .getAttribute('aria-disabled')
    ).toBe('true');
    dom.testing.fireEvent.click(dom.testing.within(menu2).getByRole('menuitem', { name: 'Falta' }));
    expect(calls.at(-1)).toEqual([[present], 'falta']);
    const absent = { ...lesson, status: 'falta', marked: true } satisfies Lesson;
    view.rerender(
        <FrequencyContent
            data={{ ...frequency, lessons: [absent] }}
            onMark={onMark}
            pending={false}
        />
    );
    expect(day().querySelector('.bg-destructive')).toBeTruthy();
    expect(bar().querySelector('.bg-destructive')).toBeTruthy();

    const menu3 = await openMenu(view);
    dom.testing.fireEvent.click(
        dom.testing.within(menu3).getByRole('menuitem', { name: 'Aula cancelada' })
    );
    expect(calls.at(-1)).toEqual([[absent], 'cancelada']);
    const cancelled = { ...lesson, status: 'cancelada', marked: true } satisfies Lesson;
    view.rerender(
        <FrequencyContent
            data={{ ...frequency, lessons: [cancelled] }}
            onMark={onMark}
            pending={false}
        />
    );
    expect(day().className).toContain('line-through');

    const menu4 = await openMenu(view);
    dom.testing.fireEvent.click(
        dom.testing.within(menu4).getByRole('menuitem', { name: 'Remover marcação' })
    );
    expect(calls.at(-1)).toEqual([[cancelled], null]);
    view.rerender(<FrequencyContent data={frequency} onMark={onMark} pending={false} />);
    expect(bar().querySelector('.bg-primary')).toBeNull();
    expect(bar().querySelector('.bg-destructive')).toBeNull();
});

test('preserva a chamada oficial do mesmo dia e desabilita o gatilho enquanto salva', async () => {
    const official = { ...lesson, id: 'oficial', status: 'presente' } satisfies Lesson;
    const calls: Parameters<MarkLessons>[] = [];
    const onMark: MarkLessons = (...args) => {
        calls.push(args);
    };
    const data = { ...frequency, lessons: [lesson, official] };
    const view = dom.testing.render(
        <FrequencyContent data={data} onMark={onMark} pending={false} />
    );
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Calendário' }));
    const menu = await openMenu(view);
    dom.testing.fireEvent.click(
        dom.testing.within(menu).getByRole('menuitem', { name: 'Presença' })
    );
    expect(calls).toEqual([[[lesson], 'presente']]);

    view.rerender(<FrequencyContent data={data} onMark={onMark} pending />);
    const day = view.getByRole('button', { name: 'Marcar aulas de 8 de outubro' });
    expect(day.hasAttribute('disabled')).toBe(true);
    dom.testing.fireEvent.click(day);
    expect(document.body.querySelector('[role="menu"]')).toBeNull();
    expect(calls).toHaveLength(1);
});
