import { describe, expect, test } from 'bun:test';

import { buildWrapped } from '../../../src/lib/wrapped.ts';
import { classroom, frequency, lesson, presences, sources } from './helpers.ts';

/** `count` faltas entre `total` aulas. */
const absent = (count: number, total: number) => [
    ...presences(total - count),
    ...Array.from({ length: count }, (_, index) =>
        lesson(`2026-05-${String(index + 10).padStart(2, '0')}`, 'falta')
    )
];

describe('presença no Wrapped', () => {
    test('sem frequência das turmas não conta presença', () => {
        const wrapped = buildWrapped(sources({ classrooms: [classroom('a')] }));

        expect(wrapped.attendance).toBeNull();
        expect(wrapped.leastLoved).toEqual([]);
        expect(wrapped.mostLoved).toBeNull();
    });

    test('conta só as aulas que já aconteceram', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            lesson('2026-12-01', 'presente'),
                            lesson('2026-12-02', 'falta'),
                            lesson('2026-12-02', 'cancelada', '14:00:00'),
                            lesson('2026-12-10', 'presente'),
                            lesson('2026-12-11', 'nao_registrada')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.attendance).toMatchObject({
            lessons: 2,
            presences: 1,
            absences: 1,
            cancelled: 1,
            percentage: 50
        });
    });

    test('soma as horas em sala pelas aulas assistidas com horário', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            lesson('2026-03-02', 'presente', '08:00:00', '09:50:00'),
                            lesson('2026-03-03', 'presente', '10:00:00', '11:50:00'),
                            lesson('2026-03-04', 'presente', null, null),
                            lesson('2026-03-05', 'falta', '10:00:00', '11:50:00')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.attendance?.hours).toBe(4);
    });

    test('separa as aulas da manhã cedo e da noite', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            lesson('2026-03-02', 'presente', '08:00:00'),
                            lesson('2026-03-03', 'presente', '10:00:00'),
                            lesson('2026-03-04', 'presente', '19:00:00'),
                            lesson('2026-03-05', 'falta', '08:00:00')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.attendance).toMatchObject({ morning: 1, night: 1 });
    });

    test('a maior sequência de presenças atravessa as turmas em ordem cronológica', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a'), classroom('b')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            lesson('2026-03-02', 'presente'),
                            lesson('2026-03-04', 'presente'),
                            lesson('2026-03-06', 'falta')
                        ])
                    ],
                    [
                        'b',
                        frequency([
                            lesson('2026-03-03', 'presente'),
                            lesson('2026-03-05', 'presente'),
                            lesson('2026-03-07', 'presente')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.attendance?.longestStreak).toBe(4);
    });

    test('o dia mais difícil é o de mais faltas, de segunda a sábado', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([
                    [
                        'a',
                        frequency([
                            lesson('2026-03-02', 'falta'),
                            lesson('2026-03-04', 'falta'),
                            lesson('2026-03-11', 'falta'),
                            lesson('2026-03-06', 'presente')
                        ])
                    ]
                ])
            })
        );

        expect(wrapped.attendance?.toughestWeekday).toBe(3);
        expect(wrapped.attendance?.weekdays.map((day) => day.weekday)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    test('sem faltas não há dia mais difícil', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: [classroom('a')],
                frequencies: new Map([['a', frequency(presences(3))]])
            })
        );

        expect(wrapped.attendance?.toughestWeekday).toBeNull();
    });

    test('as matérias que menos gostou de ir seguem a proporção de faltas, até três', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: ['a', 'b', 'c', 'd', 'e'].map((id) => classroom(id)),
                frequencies: new Map([
                    ['a', frequency(absent(1, 10))],
                    ['b', frequency(absent(5, 10))],
                    ['c', frequency(absent(2, 4))],
                    ['d', frequency(absent(3, 10))],
                    ['e', frequency(presences(10))]
                ])
            })
        );

        expect(wrapped.leastLoved.map((subject) => subject.id)).toEqual(['b', 'c', 'd']);
        expect(wrapped.leastLoved[0]).toMatchObject({
            name: 'Disciplina B1',
            absences: 5,
            presences: 5
        });
    });

    test('a mais frequentada tem menos faltas e, no empate, mais presenças', () => {
        const wrapped = buildWrapped(
            sources({
                classrooms: ['a', 'b', 'c'].map((id) => classroom(id)),
                frequencies: new Map([
                    ['a', frequency(presences(5))],
                    ['b', frequency(presences(8))],
                    ['c', frequency([...presences(9), lesson('2026-06-01', 'falta')])]
                ])
            })
        );

        expect(wrapped.mostLoved?.id).toBe('b');
    });
});
