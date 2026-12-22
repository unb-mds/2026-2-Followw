import { describe, expect, test } from 'bun:test';

import type { Lesson } from '../../../src/queries/classrooms.ts';

import { buildRecap } from '../../../src/lib/recap/summary.ts';

// terça e quinta, 14:00 às 15:50; 2026.2 está em aulas em setembro
const classroom = { name: 'Cálculo 2', semester: '2026.2', schedule: '35T23' };
const recap = (extra = {}) =>
    buildRecap({ classrooms: [classroom], month: '2026-09', today: '2026-10-02', ...extra });

describe('resumo do mês', () => {
    test('conta as horas e os dias de aula do horário', () => {
        const result = recap();
        expect(result?.days).toBeGreaterThan(5);
        expect(result?.hours).toBeGreaterThan(10);
    });

    test('no mês em curso só conta até hoje', () => {
        expect(recap({ today: '2026-09-08' })?.days).toBeLessThan(recap()?.days ?? 0);
    });

    test('ordena as matérias pelo tempo em aula', () => {
        const short = { name: 'Física 1', semester: '2026.2', schedule: '2T2' };
        const names = recap({ classrooms: [short, classroom] })?.subjects.map((item) => item.name);
        expect(names).toEqual(['Cálculo 2', 'Física 1']);
    });

    test('acha o dia mais puxado e o turno das aulas', () => {
        const extra = { name: 'Física 1', semester: '2026.2', schedule: '3N12' };
        const result = recap({ classrooms: [classroom, extra] });
        expect(result?.busiestWeekday).toBe(2);
        expect(result?.shifts.morning).toBe(0);
        expect(result?.shifts.night).toBeGreaterThan(0);
    });

    test('sem turma com horário não há resumo', () => {
        expect(recap({ classrooms: [{ ...classroom, schedule: null }] })).toBeNull();
    });
});

const lesson = (index: number, status: Lesson['status']): Lesson => ({
    id: String(index),
    occurred_on: `2026-09-${String(index + 1).padStart(2, '0')}`,
    start_time: '14:00:00',
    end_time: '15:50:00',
    status,
    absences: status === 'falta' ? 2 : 0,
    marked: false
});

describe('presença no resumo', () => {
    test('soma presenças e faltas em horas-aula', () => {
        const lessons = Array.from({ length: 10 }, (_, index) =>
            lesson(index, index ? 'presente' : 'falta')
        );
        expect(recap({ lessons })?.attendance).toEqual({
            percentage: 90,
            presences: 18,
            absences: 2
        });
    });

    test('não conta chamada lançada para uma data futura', () => {
        const lessons = [lesson(0, 'presente'), lesson(10, 'falta')];
        expect(recap({ lessons, today: '2026-09-08', minLessons: 1 })?.attendance).toEqual({
            percentage: 100,
            presences: 2,
            absences: 0
        });
    });

    test('com pouca chamada lançada não mostra porcentagem', () => {
        expect(recap({ lessons: [lesson(1, 'presente')] })?.attendance).toBeNull();
    });
});
