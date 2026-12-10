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

test('cicla presença, falta e não registrada no calendário e atualiza a barra após salvar', () => {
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

    dom.testing.fireEvent.click(day());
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

    dom.testing.fireEvent.click(day());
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

    dom.testing.fireEvent.click(day());
    expect(calls.at(-1)).toEqual([[absent], null]);
    view.rerender(<FrequencyContent data={frequency} onMark={onMark} pending={false} />);
    expect(day().getAttribute('title')).toContain('presença');
    expect(bar().querySelector('.bg-primary')).toBeNull();
    expect(bar().querySelector('.bg-destructive')).toBeNull();
});

test('preserva a chamada oficial do mesmo dia e bloqueia novos cliques enquanto salva', () => {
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
    dom.testing.fireEvent.click(view.getByRole('button', { name: 'Marcar aulas de 8 de outubro' }));
    expect(calls).toEqual([[[lesson], 'presente']]);
    view.rerender(<FrequencyContent data={data} onMark={onMark} pending />);
    const day = view.getByRole('button', { name: 'Marcar aulas de 8 de outubro' });
    expect(day.hasAttribute('disabled')).toBe(true);
    dom.testing.fireEvent.click(day);
    expect(calls).toHaveLength(1);
});

test.each([
    { statuses: ['presente', 'presente'], next: 'falta' },
    { statuses: ['falta', 'falta'], next: null },
    { statuses: ['cancelada', 'cancelada'], next: null },
    { statuses: ['cancelada', 'presente'], next: null, ids: [] },
    { statuses: ['presente', 'falta'], next: null, ids: [] },
    { statuses: ['nao_registrada', 'presente'], next: 'presente', ids: ['primeira'] }
] satisfies { statuses: Lesson['status'][]; next: 'presente' | 'falta' | null; ids?: string[] }[])(
    'preserva marcações distintas e a chamada oficial com $statuses',
    ({ statuses, next, ids = ['primeira', 'segunda'] }) => {
        const first = {
            ...lesson,
            id: 'primeira',
            status: statuses[0],
            marked: statuses[0] !== 'nao_registrada'
        };
        const second = {
            ...lesson,
            id: 'segunda',
            status: statuses[1],
            marked: statuses[1] !== 'nao_registrada'
        };
        const official = { ...lesson, id: 'oficial', status: 'falta' } satisfies Lesson;
        const calls: Parameters<MarkLessons>[] = [];
        const view = dom.testing.render(
            <FrequencyContent
                data={{ ...frequency, lessons: [second, first, official] }}
                onMark={(...args) => {
                    calls.push(args);
                }}
                pending={false}
            />
        );
        dom.testing.fireEvent.click(view.getByRole('button', { name: 'Calendário' }));
        const day = view.getByRole('gridcell', { name: /^8 de outubro:/ });
        const mark = dom.testing.within(day).queryByRole('button');
        if (mark) dom.testing.fireEvent.click(mark);
        expect(calls).toEqual(
            ids.length ? [[[first, second].filter((item) => ids.includes(item.id)), next]] : []
        );
    }
);
