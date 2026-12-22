import { describe, expect, test } from 'bun:test';

import type { UserProfile } from '../../../src/queries/me.ts';
import type { WrappedSummary } from '../../../src/queries/wrapped.ts';

import { toWrapped, wrappedCourseLabel, wrappedYear } from '../../../src/lib/wrapped.ts';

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
        semesters: ['2026.1', '2026.2']
    },
    attendance: {
        lessons: 10,
        presences: 9,
        absences: 1,
        hours: 18,
        percentage: 90,
        morning: 0,
        night: 0,
        weekdays: [],
        toughest_weekdays: [3]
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
    grades: { counts: [{ grade: 'SS', count: 1 }], total: 1, best: ['CÁLCULO 1'], pending: 0 },
    course_progress: { start: 31.3, end: 35.3, hours: 120 },
    persona: 'estrategista',
    unlocked_personas: ['estrategista'],
    badges: [],
    partial_members: false,
    badge_claimed: false
};

describe('Wrapped da API', () => {
    test('junta curso e semestre como no perfil', () => {
        expect(wrappedCourseLabel({ course: 'Engenharia de Software', period: 5 })).toBe(
            'Engenharia de Software · 5º semestre'
        );
        expect(wrappedCourseLabel({ course: null, period: 3 })).toBe('3º semestre');
        expect(wrappedCourseLabel({ course: 'Direito', period: null })).toBe('Direito');
        expect(wrappedCourseLabel({ course: null, period: null })).toBeNull();
    });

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
        expect(wrapped.grades?.best).toEqual(['Cálculo 1']);
    });

    test('traduz o dia mais difícil e a personalidade', () => {
        const wrapped = toWrapped(summary, user);

        expect(wrapped.attendance).toMatchObject({ toughestWeekdays: [3] });
        expect(wrapped.campusYear).toBe(2);
        expect(wrapped.integralization).toBe(40);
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

    test('mantém o ano fixo em 2026', () => {
        expect(wrappedYear()).toBe(2026);
    });

    test('traduz os percentis comparativos da API', () => {
        const wrapped = toWrapped(
            {
                ...summary,
                comparisons: {
                    integralization_percentile: 90,
                    attendance_hours_percentile: 68,
                    ss_percentile: 47
                }
            },
            user
        );

        expect(wrapped.comparisons).toEqual({
            integralizationPercentile: 90,
            attendanceHoursPercentile: 68,
            ssPercentile: 47
        });
        expect(toWrapped(summary, user).comparisons).toBeNull();
    });
});
