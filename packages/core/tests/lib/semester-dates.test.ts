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
    ['2026-08-01', 2, 0, 'até o início das aulas'],
    ['2026-08-03', 27, 0, 'até o fim das aulas'],
    ['2026-08-30', 0, 100, 'Último dia de aulas'],
    ['2026-09-02', 0, 100, 'Período de aulas encerrado']
])('contagem do semestre em %s informa o rótulo certo', (today, remaining, percent, label) => {
    expect(semesterCountdown(semester, today)).toEqual({ remaining, percent, label });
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
