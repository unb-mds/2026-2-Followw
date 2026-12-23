import { expect, test } from 'bun:test';

import type { SemesterCalendar } from '../../src/calendar.ts';
import type { Classroom } from '../../src/queries/classrooms.ts';

import { semesterCountdown, semesterProgress } from '../../src/lib/semester-dates.ts';
import { countsInSemester, isEnrolled } from '../../src/queries/classrooms.ts';

const semester: SemesterCalendar = {
    semester: '2026.2',
    name: '2º semestre de 2026',
    period: { start: '2026-08-01', end: '2026-09-30' },
    classes: { start: '2026-08-03', end: '2026-08-30', instructional_days: 20 },
    events: []
};
const classroom: Classroom = {
    id: '1',
    sigaa_id: 1,
    number: '1',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0001', name: 'Disciplina' },
    professors: []
};

test.each([
    ['2026-07-30', 0, 31],
    ['2026-08-03', 0, 27],
    ['2026-08-29', 96, 1],
    ['2026-08-30', 100, 0],
    ['2026-09-02', 100, 0]
])('progresso usa o período de aulas em %s', (today, percent, remaining) => {
    expect(semesterProgress(semester, today)).toEqual({ percent, remaining });
});

test.each([
    [{ status: 'trancado' }, false, false],
    [{ status: 'denied' }, false, false],
    [{ status: 'pending_enrollment' }, true, false],
    [{ status: 'cursando', sigaa_id: null }, true, false],
    [{ status: 'concluido', current: false, sigaa_id: null }, true, true],
    [{ status: 'cursando' }, true, true]
] satisfies [Partial<Classroom>, boolean, boolean][])(
    'turma %o conta no semestre e tem matrícula efetivada',
    (fields, counts, enrolled) => {
        expect(countsInSemester({ ...classroom, ...fields })).toBe(counts);
        expect(isEnrolled({ ...classroom, ...fields })).toBe(enrolled);
    }
);

test.each([
    ['2026-08-02', 0, 1],
    ['2026-08-03', 100, 0],
    ['2026-08-04', 100, 0]
])(
    'mantém o progresso finito para um período de um único dia em %s',
    (today, percent, remaining) => {
        const singleDay = {
            ...semester,
            classes: { ...semester.classes, end: semester.classes.start }
        };
        expect(semesterProgress(singleDay, today)).toEqual({ percent, remaining });
    }
);

test.each([
    ['2026-12-01', 'in_classes', '2026.2', 13, 90],
    ['2026-12-14', 'in_classes', '2026.2', 0, 100],
    ['2027-01-11', 'in_classes', '2026.4', 37, 0],
    ['2027-02-17', 'in_classes', '2026.4', 0, 100]
] as const)(
    'retorna o progresso das aulas em andamento em %s',
    (today, kind, expectedSemester, remaining, percent) => {
        expect(semesterCountdown(today)).toMatchObject({
            kind,
            semester: { semester: expectedSemester },
            remaining,
            percent
        });
    }
);

test.each([
    ['2026-07-19', '2026.2', 22],
    ['2026-07-22', '2026.2', 19],
    ['2026-12-15', '2026.4', 27],
    ['2026-12-16', '2026.4', 26],
    ['2026-12-20', '2026.4', 22],
    ['2027-01-02', '2026.4', 9],
    ['2027-01-10', '2026.4', 1],
    ['2027-02-18', '2027.1', 25],
    ['2027-02-23', '2027.1', 20]
] as const)(
    'aponta para o próximo início de aulas fora do período letivo em %s',
    (today, expectedSemester, remaining) => {
        expect(semesterCountdown(today)).toMatchObject({
            kind: 'upcoming',
            semester: { semester: expectedSemester },
            remaining
        });
    }
);

test('escolhe o início de aulas mais próximo mesmo com semestres fora de ordem', () => {
    const later: SemesterCalendar = {
        ...semester,
        semester: '2027.1',
        classes: { start: '2027-03-15', end: '2027-07-16', instructional_days: 100 }
    };
    const vacation: SemesterCalendar = {
        ...semester,
        semester: '2026.4',
        classes: { start: '2027-01-11', end: '2027-02-17', instructional_days: 30 }
    };
    expect(semesterCountdown('2026-12-16', [later, vacation])).toMatchObject({
        kind: 'upcoming',
        semester: { semester: '2026.4' },
        remaining: 26
    });
});

test('retorna indefinido quando não há aulas em andamento nem próximo período no calendário', () => {
    expect(semesterCountdown('2028-02-16')).toBeUndefined();
    expect(semesterCountdown('2028-02-23')).toBeUndefined();
});
