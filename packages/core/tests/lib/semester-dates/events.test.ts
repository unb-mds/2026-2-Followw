import { expect, test } from 'bun:test';

import type { CalendarEvent } from '../../../src/calendar.ts';
import type { Classroom, ClassroomPost } from '../../../src/queries/classrooms.ts';

import { getSemester, listSemesters } from '../../../src/calendar.ts';
import {
    calendarSemestersForMonth,
    semesterCalendarEvents,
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
        ['2026-12-30', 'Matrícula Extraordinária (Início)'],
        ['2027-01-05', 'Matrícula Extraordinária (Fim)']
    ]);
});

test('identifica os semestres que cruzam o mês visualizado', () => {
    expect(calendarSemestersForMonth('2026-01')).toEqual(['2025.4']);
    expect(calendarSemestersForMonth('2026-02')).toEqual(['2025.4', '2026.1']);
    expect(calendarSemestersForMonth('2026-11')).toEqual(['2026.2']);
    expect(calendarSemestersForMonth('2026-12')).toEqual(['2026.2', '2026.4']);
    expect(calendarSemestersForMonth('2027-01')).toEqual(['2026.4']);
    expect(calendarSemestersForMonth('2026-05')).toEqual(['2026.1']);
    expect(calendarSemestersForMonth('2028-03')).toEqual([]);
});

test.each([
    ['2026.2', '2026-08-10', '2026-08-06', '2026-10-09', 'Resultado da Rematrícula · Até 12h'],
    ['2027.2', '2027-08-09', '2027-08-05', '2027-10-08', 'Resultado da Rematrícula']
])('aplica o padrão de datas ao semestre %s', (semester, classes, processing, deadline, result) => {
    const entries = semesterDates(getSemester(semester)!.events);
    const find = (title: string) => entries.find((entry) => entry.title === title);

    expect(find('Início das Aulas')).toMatchObject({
        date: classes,
        summary: { title: 'Início das Aulas', kind: 'date' }
    });
    expect(find('Processamento da Rematrícula (Fim)')?.date).toBe(processing);
    expect(find('Processamento da Rematrícula (Início)')).toBeUndefined();
    expect(find(result)?.date).toBe(processing);
    expect(find('Matrícula Extraordinária e Retirada de Disciplinas (Início)')).toBeDefined();
    expect(find('Matrícula Extraordinária e Retirada de Disciplinas (Fim)')).toBeDefined();
    expect(find('Trancamento Parcial de Matrícula Automático (Fim)')).toMatchObject({
        date: deadline,
        summary: { kind: 'deadline', start: classes, end: deadline }
    });
    expect(find('Trancamento Parcial de Matrícula Automático (Início)')).toBeUndefined();
});

test('aplica o padrão de datas e horários oficiais ao semestre 2027.1', () => {
    const entries = semesterDates(getSemester('2027.1')!.events);
    const find = (title: string) => entries.find((entry) => entry.title === title);

    expect(find('Matrícula Regular · Início às 7h')).toMatchObject({
        date: '2027-02-24',
        until: '2027-03-01',
        summary: { title: 'Matrícula Regular', kind: 'period' }
    });
    expect(find('Processamento da Matrícula')?.date).toBe('2027-03-02');
    expect(find('Resultado da Matrícula · Até 12h')?.date).toBe('2027-03-03');
    expect(find('Rematrícula · Início às 7h')?.date).toBe('2027-03-05');
    expect(find('Rematrícula · Fim às 23h59')?.date).toBe('2027-03-08');
    expect(find('Processamento da Rematrícula')?.date).toBe('2027-03-09');
    expect(find('Resultado da Rematrícula · Até 12h')?.date).toBe('2027-03-10');
    expect(find('Matrícula Extraordinária e Retirada de Disciplinas · Início às 14h')?.date).toBe(
        '2027-03-10'
    );
    expect(find('Matrícula Extraordinária e Retirada de Disciplinas · Fim às 23h59')?.date).toBe(
        '2027-03-15'
    );
    expect(find('Início das Aulas')).toMatchObject({
        date: '2027-03-15',
        summary: { title: 'Início das Aulas', kind: 'date' }
    });
    expect(find('Ponto Facultativo')?.date).toBe('2027-03-27');
    expect(find('Trancamento Parcial de Matrícula Automático (Fim)')).toMatchObject({
        date: '2027-05-15',
        summary: { kind: 'deadline', start: '2027-03-15', end: '2027-05-15' }
    });
    expect(find('Trancamento Geral de Matrícula Automático (Fim)')).toMatchObject({
        date: '2027-06-15',
        summary: { kind: 'deadline', start: '2027-02-23', end: '2027-06-15' }
    });
    expect(find('Solicitação de Revisão de Menção Final de 2027.1')).toMatchObject({
        date: '2027-08-20',
        summary: { title: 'Solicitação de Revisão de Menção Final de 2027.1', kind: 'date' }
    });
});

test.each([
    ['2025.4', '2026-01-24'],
    ['2026.4', '2027-01-27'],
    ['2027.4', '2028-01-26']
])('mostra apenas o trancamento parcial no verão %s', (semester, deadline) => {
    const entries = semesterDates(getSemester(semester)!.events);
    expect(entries.some(({ title }) => title.startsWith('Trancamento Geral'))).toBe(false);
    expect(entries.find(({ title }) => title.startsWith('Trancamento Parcial'))?.date).toBe(
        deadline
    );
});

test('mostra os pontos facultativos de junho como dias avulsos', () => {
    const events = getSemester('2026.1')!.events.filter(
        ({ category, start_date }) =>
            category === 'optional_holiday' && start_date.startsWith('2026-06')
    );
    expect(semesterDates(events).map(({ date, title, summary }) => [date, title, summary])).toEqual(
        [
            ['2026-06-04', 'Corpus Christi', undefined],
            ['2026-06-05', 'Ponto Facultativo', undefined],
            ['2026-06-06', 'Ponto Facultativo', undefined]
        ]
    );
});

test('exibe o primeiro dia letivo de cada semestre a partir do período oficial', () => {
    for (const semester of listSemesters()) {
        const starts = semesterCalendarEvents(semester).filter(({ id }) => id === 'semester_start');
        expect(starts.map(({ start_date, end_date }) => [start_date, end_date])).toEqual([
            [semester.period.start, semester.period.start]
        ]);
        expect(semesterDates(starts)[0]?.summary).toBeUndefined();
    }
});

test('informa o último dia do período oficial no item de início', () => {
    const enrollment = {
        ...event('2026-12-30', 'Matrícula Extraordinária'),
        end_date: '2027-01-05',
        category: 'enrollment'
    };
    expect(semesterDates([enrollment]).map(({ until }) => until)).toEqual([
        '2027-01-05',
        undefined
    ]);
});
