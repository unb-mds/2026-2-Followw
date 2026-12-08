import { expect, test } from 'bun:test';

import type { CalendarEvent, SemesterCalendar } from '../../../src/calendar.ts';
import type { Classroom, ClassroomPost } from '../../../src/queries/classrooms.ts';

import { listSemesters } from '../../../src/calendar.ts';
import {
    calendarSemesters,
    calendarSemestersForMonth,
    semesterDates
} from '../../../src/lib/semester-dates.ts';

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
    const historical: Classroom = {
        ...classroom,
        id: 'antiga',
        sigaa_id: null,
        semester: '2026.1',
        current: false
    };
    const dates = semesterDates(
        [event('2026-12-14', 'Fim das aulas'), event('2026-08-10', 'Início das aulas')],
        [
            {
                classroom,
                posts: [
                    assessment(),
                    assessment({
                        id: 'assessment:2',
                        starts_on: '2026-09-01',
                        title: 'Primeira prova'
                    })
                ]
            },
            {
                classroom: historical,
                posts: [
                    assessment({
                        id: 'assessment:3',
                        starts_on: '2026-05-10',
                        title: 'Prova antiga'
                    })
                ]
            }
        ]
    );
    expect(dates.map(({ date, title }) => [date, title])).toEqual([
        ['2026-05-10', 'Prova antiga'],
        ['2026-08-10', 'Início das aulas'],
        ['2026-09-01', 'Primeira prova'],
        ['2026-12-01', 'Prova'],
        ['2026-12-14', 'Fim das aulas']
    ]);
    expect(dates[0].classroom).toBe(historical);
    expect(dates[1].classroom).toBeUndefined();
});

test('ignora notícias e avaliações sem data mesmo quando publicadas na turma', () => {
    const dates = semesterDates(
        [],
        [
            {
                classroom,
                posts: [
                    assessment({ id: 'news:1', type: 'news' }),
                    assessment({ id: 'assessment:2', starts_on: null }),
                    assessment({ id: 'assessment:3', title: 'Prova válida' }),
                    assessment({
                        id: 'material:arquivo',
                        type: 'material',
                        material_kind: 'file',
                        starts_on: '2026-11-30',
                        ends_on: '2026-12-02',
                        title: 'Arquivo ignorado'
                    }),
                    assessment({
                        id: 'material:acao-sem-prazo',
                        type: 'material',
                        material_kind: 'action',
                        starts_on: null,
                        ends_on: null,
                        title: 'Ação sem prazo'
                    })
                ]
            }
        ]
    );
    expect(dates.map(({ title }) => title)).toEqual(['Prova válida']);
});

test('inclui tarefas das turmas pela data final preservando o vínculo da turma', () => {
    const dates = semesterDates(
        [],
        [
            {
                classroom,
                posts: [
                    assessment({
                        id: 'material:tarefa',
                        type: 'material',
                        material_kind: 'action',
                        title: 'Relatório do laboratório',
                        starts_on: '2026-11-30',
                        ends_on: '2026-12-02'
                    })
                ]
            }
        ]
    );
    expect(dates).toEqual([
        {
            id: 'task:turma:material:tarefa',
            date: '2026-12-02',
            title: 'Relatório do laboratório',
            classroom,
            kind: 'task'
        }
    ]);
});

test.each(['trancado', 'denied', 'pending_enrollment'] as const)(
    'não inclui avaliações de matrícula com situação %s',
    (status) => {
        expect(
            semesterDates([], [{ classroom: { ...classroom, status }, posts: [assessment()] }])
        ).toEqual([]);
    }
);

test('deduplica avaliações pelo id e preserva duas avaliações com mesmo título no mesmo dia', () => {
    const official = event('2026-12-01', 'Prova');
    const dates = semesterDates(
        [official, official],
        [
            {
                classroom,
                posts: [
                    assessment({ id: 'assessment:1', title: 'Prova' }),
                    assessment({ id: 'assessment:1', title: 'Prova' }),
                    assessment({ id: 'assessment:2', title: 'Prova' })
                ]
            }
        ]
    );
    expect(dates.map(({ id }) => id)).toEqual([
        'calendar:2026-12-01:Prova',
        'assessment:turma:assessment:1',
        'assessment:turma:assessment:2'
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

test('identifica os semestres que cruzam o mês visualizado', () => {
    expect(calendarSemestersForMonth('2026-11')).toEqual(['2026.2']);
    expect(calendarSemestersForMonth('2026-12')).toEqual(['2026.2', '2026.4']);
    expect(calendarSemestersForMonth('2027-01')).toEqual(['2026.4']);
    expect(calendarSemestersForMonth('2026-05')).toEqual(['2026.1']);
    expect(calendarSemestersForMonth('2028-03')).toEqual([]);
});

const semesterNames = (today: string, semesters?: readonly SemesterCalendar[]) =>
    calendarSemesters(today, semesters).map(({ semester }) => semester);

test('limita os semestres do calendário até o mesmo período do ano anterior', () => {
    const withPreviousSummer: SemesterCalendar[] = [
        {
            semester: '2025.4',
            name: 'Verão 2026',
            period: { start: '2025-12-20', end: '2026-02-22' },
            classes: { start: '2026-01-12', end: '2026-02-18', instructional_days: 30 },
            events: []
        },
        ...listSemesters()
    ];

    expect(semesterNames('2027-04-10', withPreviousSummer)).toEqual([
        '2026.1',
        '2026.2',
        '2026.4',
        '2027.1',
        '2027.2',
        '2027.4'
    ]);
    expect(semesterNames('2027-07-20')).toEqual([
        '2026.1',
        '2026.2',
        '2026.4',
        '2027.1',
        '2027.2',
        '2027.4'
    ]);
    expect(semesterNames('2027-07-21')).toEqual(['2026.2', '2026.4', '2027.1', '2027.2', '2027.4']);
    expect(semesterNames('2027-12-20')).toEqual(['2026.4', '2027.1', '2027.2', '2027.4']);
    expect(semesterNames('2028-05-10')).toEqual(['2026.4', '2027.1', '2027.2', '2027.4']);
});

test('exibe 2025.2 no histórico sem incluí-lo no calendário acadêmico compartilhado', () => {
    const semesters = calendarSemesters('2026-12-08');

    expect(listSemesters().some(({ semester }) => semester === '2025.2')).toBe(false);
    expect(semesters[0]?.semester).toBe('2025.2');
    expect(calendarSemestersForMonth('2025-12', semesters)).toEqual(['2025.2']);
});
