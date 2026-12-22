import { expect, setSystemTime, test } from 'bun:test';

import type { PlannedClass } from '../../src/lib/planned-schedule.ts';
import type { Classroom } from '../../src/queries/classrooms.ts';

import { fullSchedule, studentClassrooms } from '../../src/lib/planned-schedule.ts';

const item: PlannedClass = {
    code: 'MAT0025',
    name: 'Cálculo 1',
    hours: 60,
    number: '01',
    semester: '2026.4',
    professors: []
};
const sent = { ...item, submitted_at: '2026-12-23T12:00:00-03:00' };
const inSigaa = (status: Classroom['status'], number = '01'): Classroom[] => [
    {
        id: 'a',
        number,
        semester: '2026.4',
        current: true,
        professors: [],
        subject: { code: 'MAT0025', name: 'Cálculo 1' },
        status
    }
];

const statuses = (planned: PlannedClass[], classrooms: Classroom[]) =>
    fullSchedule(studentClassrooms(classrooms, planned), planned).items.map(
        ({ number, status }) => [number, status]
    );

test('as turmas do SIGAA entram na grade mesmo sem terem sido planejadas', () => {
    expect(statuses([], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
    expect(statuses([], inSigaa('pending_enrollment'))).toEqual([['01', 'pending']]);
    expect(statuses([], inSigaa('concluido'))).toEqual([]);
    expect(statuses([], inSigaa('trancado'))).toEqual([]);
});

test('a turma planejada que já está no SIGAA não se repete', () => {
    expect(statuses([item], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
    expect(statuses([item], inSigaa('cursando', '02'))).toEqual([
        ['02', 'enrolled'],
        ['01', undefined]
    ]);
});

test('a resposta do SIGAA vale mais que o envio pelo Followw', () => {
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        expect(studentClassrooms([], [item, sent])).toHaveLength(1);
        expect(statuses([sent], [])).toEqual([['01', 'pending']]);
        expect(statuses([sent], inSigaa('cursando'))).toEqual([['01', 'enrolled']]);
        expect(statuses([sent], inSigaa('denied'))).toEqual([['01', undefined]]);
    } finally {
        setSystemTime();
    }
});

const schedule = (marks: Partial<PlannedClass>, status: Classroom['status']) => {
    const planned = [{ ...item, ...marks }];
    const result = fullSchedule(studentClassrooms(inSigaa(status), planned), planned);
    return [result.items.length, result.removals.length, result.removed.length];
};

test('a turma em processamento só pode sair com a matrícula aberta', () => {
    const removed = { removed_at: '2026-12-23T12:00:00-03:00' };
    setSystemTime(new Date('2026-12-24T12:00:00-03:00'));
    try {
        expect(schedule({ removing: true }, 'pending_enrollment')).toEqual([0, 1, 0]);
        expect(schedule({ removing: true }, 'cursando')).toEqual([1, 0, 0]);
        expect(schedule(removed, 'pending_enrollment')).toEqual([0, 0, 1]);
        expect(schedule(removed, 'cursando')).toEqual([1, 0, 1]);
        setSystemTime(new Date('2026-12-29T12:00:00-03:00'));
        expect(schedule({ removing: true }, 'pending_enrollment')).toEqual([1, 0, 0]);
    } finally {
        setSystemTime();
    }
});
