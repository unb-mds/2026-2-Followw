import { describe, expect, test } from 'bun:test';

import type { UserProfile } from '../../../src/queries/me.ts';
import type { WrappedSummary } from '../../../src/queries/wrapped.ts';

import { toWrapped } from '../../../src/lib/wrapped.ts';

const user: UserProfile = {
    name: 'MARIA DA SILVA',
    registration: '202600001',
    photo: null,
    bio: null,
    unit: null,
    course: { id: 1, name: 'ENGENHARIA DE SOFTWARE', shift: null },
    entry_semester: '2025.1',
    integralization: 40,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

const person = (name: string) => ({
    key: name,
    name,
    photo: null,
    classrooms: 2,
    hours: 10,
    subjects: ['CÁLCULO 1']
});

const summary: WrappedSummary = {
    year: 2026,
    campus_year: 2,
    subjects: {
        count: 2,
        hours: 120,
        semesters: ['2026.1', '2026.2'],
        units: [
            { unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' }, count: 1 },
            { unit: { id: 1, code: null, name: 'INSTITUTO DE FÍSICA - BRASÍLIA' }, count: 1 }
        ]
    },
    attendance: {
        lessons: 10,
        presences: 9,
        absences: 1,
        cancelled: 0,
        hours: 18,
        percentage: 90,
        morning: 0,
        night: 0,
        longest_streak: 7,
        weekdays: [],
        toughest_weekday: 3
    },
    least_loved: [
        {
            classroom_id: 'a',
            code: 'MAT0025',
            name: 'CÁLCULO 1',
            presences: 9,
            absences: 1,
            absence_rate: 0.1
        }
    ],
    most_loved: null,
    professors: [person('ANA SOUZA')],
    classmates: { total: 40, top: [person('EDUARDO GASPAR')] },
    posts: { materials: 1, news: 2, assessments: 0, chattiest: { name: 'CÁLCULO 1', count: 2 } },
    grades: { counts: [{ grade: 'SS', count: 1 }], total: 1, best: ['CÁLCULO 1'], pending: 0 },
    course_progress: { start: 31.3, end: 35.3, hours: 120, projected: true },
    persona: 'estrategista',
    unlocked_personas: ['estrategista']
};

describe('Wrapped da API', () => {
    test('deixa nomes de pessoas, matérias e curso legíveis', () => {
        const wrapped = toWrapped(summary, user);

        expect(wrapped.firstName).toBe('Maria');
        expect(wrapped.course).toBe('Engenharia de Software');
        expect(wrapped.professors[0]).toMatchObject({ name: 'Ana Souza', subjects: ['Cálculo 1'] });
        expect(wrapped.classmates?.top[0].name).toBe('Eduardo Gaspar');
        expect(wrapped.leastLoved[0]).toMatchObject({
            id: 'a',
            name: 'Cálculo 1',
            absenceRate: 0.1
        });
        expect(wrapped.posts?.chattiest?.name).toBe('Cálculo 1');
        expect(wrapped.grades?.best).toEqual(['Cálculo 1']);
    });

    test('mostra a sigla do departamento e, sem ela, o nome', () => {
        expect(toWrapped(summary, user).subjects.units).toEqual([
            { name: 'FCTE', count: 1 },
            { name: 'Instituto de Física', count: 1 }
        ]);
    });

    test('traduz a sequência, o dia mais difícil e a personalidade', () => {
        const wrapped = toWrapped(summary, user);

        expect(wrapped.attendance).toMatchObject({ longestStreak: 7, toughestWeekday: 3 });
        expect(wrapped.campusYear).toBe(2);
        expect(wrapped.persona).toMatchObject({
            key: 'estrategista',
            title: 'Mestre das Faltas'
        });
    });

    test('formata todas as personalidades desbloqueadas no ano', () => {
        const wrapped = toWrapped(
            { ...summary, persona: 'foguete', unlocked_personas: ['foguete', 'estrategista'] },
            user
        );

        expect(wrapped.unlockedPersonas.map(({ key }) => key)).toEqual(['foguete', 'estrategista']);
        expect(wrapped.unlockedPersonas[0].description).toBe('Você não tem ré');
    });

    test('separa o critério do texto do Foguete', () => {
        const foguete = toWrapped({ ...summary, persona: 'foguete' }, user).persona;

        expect(foguete).toEqual({
            key: 'foguete',
            title: 'Foguete da Integralização',
            description: 'Você não tem ré',
            criterion: 'Integralize pelo menos 20% no ano.'
        });
    });
});
