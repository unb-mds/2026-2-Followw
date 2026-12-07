import { expect, test } from 'bun:test';

import type { CalendarEvent } from '../../../src/calendar.ts';
import type { Classroom, ClassroomPost } from '../../../src/queries/classrooms.ts';

import { semesterDates } from '../../../src/lib/semester-dates.ts';

const classroom: Classroom = {
    id: 'turma',
    sigaa_id: 101,
    number: '01',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0001', name: 'Disciplina' },
    professors: []
};
const event = (date: string, name: string): CalendarEvent => ({
    name,
    start_date: date,
    end_date: date,
    category: 'academic'
});
const assessment = (fields: Partial<ClassroomPost> = {}): ClassroomPost => ({
    id: 'assessment:1',
    type: 'assessment',
    title: 'Prova',
    starts_on: '2026-12-01',
    attachments: [],
    ...fields
});

test('intercala datas oficiais e avaliações em ordem cronológica preservando o histórico', () => {
    const dates = semesterDates(
        [event('2026-12-14', 'Fim das aulas'), event('2026-08-10', 'Início das aulas')],
        [
            {
                classroom,
                posts: [
                    assessment(),
                    assessment({ starts_on: '2026-09-01', title: 'Primeira prova' })
                ]
            }
        ]
    );
    expect(dates.map(({ date, title }) => [date, title])).toEqual([
        ['2026-08-10', 'Início das aulas'],
        ['2026-09-01', 'Primeira prova'],
        ['2026-12-01', 'Prova'],
        ['2026-12-14', 'Fim das aulas']
    ]);
    expect(dates[1].classroom).toBe(classroom);
    expect(dates[0].classroom).toBeUndefined();
});

test('ignora notícias e avaliações sem data mesmo quando publicadas na turma', () => {
    const dates = semesterDates(
        [],
        [
            {
                classroom,
                posts: [
                    assessment({ type: 'news' }),
                    assessment({ starts_on: null }),
                    assessment({ title: 'Prova válida' })
                ]
            }
        ]
    );
    expect(dates.map(({ title }) => title)).toEqual(['Prova válida']);
});

test.each(['trancado', 'denied', 'pending_enrollment'] as const)(
    'não inclui avaliações de matrícula com situação %s',
    (status) => {
        expect(
            semesterDates([], [{ classroom: { ...classroom, status }, posts: [assessment()] }])
        ).toEqual([]);
    }
);

test('deduplica postagens e datas oficiais sem confundir os dois tipos de evento', () => {
    const official = event('2026-12-01', 'Prova');
    const dates = semesterDates(
        [official, official],
        [{ classroom, posts: [assessment(), assessment()] }]
    );
    expect(dates.map(({ id }) => id)).toEqual([
        'calendar:2026-12-01:Prova',
        'assessment:turma:2026-12-01:Prova'
    ]);
});

test('não altera a ordem dos dados recebidos', () => {
    const calendar = [event('2026-12-14', 'Fim'), event('2026-08-10', 'Início')];
    expect(semesterDates(calendar)).toHaveLength(2);
    expect(calendar.map(({ name }) => name)).toEqual(['Fim', 'Início']);
});

test('marca a abertura e o fim dos prazos oficiais mesmo quando seguem no próximo mês', () => {
    const enrollment = {
        ...event('2026-12-30', 'Matrícula Extraordinária'),
        end_date: '2027-01-05',
        category: 'enrollment'
    };
    expect(semesterDates([enrollment]).map(({ date, title }) => [date, title])).toEqual([
        ['2026-12-30', 'Matrícula Extraordinária (início)'],
        ['2027-01-05', 'Matrícula Extraordinária (fim)']
    ]);
});
