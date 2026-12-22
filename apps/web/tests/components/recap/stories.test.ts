import type { Recap } from '@followw/core/lib/recap/summary.ts';

import { describe, expect, test } from 'bun:test';

import { buildRecapStories } from '#/components/recap/stories';

const recap: Recap = {
    month: '2026-10',
    hours: 58,
    days: 19,
    subjects: [{ name: 'Cálculo 2', hours: 30 }],
    busiestWeekday: 2,
    shifts: { morning: 22, afternoon: 36, night: 0 },
    holidays: ['Nossa Senhora Aparecida'],
    attendance: { percentage: 92, presences: 48, absences: 4 }
};
const ids = (value: Recap) => buildRecapStories(value).map((story) => story.id);

describe('cartas do recap', () => {
    test('seguem a ordem e terminam no resumo', () => {
        expect(ids(recap)).toEqual(['horas', 'materias', 'ritmo', 'presenca', 'resumo']);
    });

    test('sem chamada mostram os dias sem aula', () => {
        expect(ids({ ...recap, attendance: null })).toContain('folgas');
    });

    test('sem chamada nem folga pulam a carta', () => {
        expect(ids({ ...recap, attendance: null, holidays: [] })).toEqual([
            'horas',
            'materias',
            'ritmo',
            'resumo'
        ]);
    });
});
