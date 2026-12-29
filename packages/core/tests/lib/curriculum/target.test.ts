import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';

import { listSemesters } from '../../../src/calendar.ts';
import { flowTarget } from '../../../src/lib/curriculum/target.ts';

const user = { course: { id: 7, name: 'Computação', shift: null }, entry_semester: '2020.1' };

describe('flowTarget', () => {
    afterEach(() => setSystemTime());

    test('curso do aluno usa o ingresso dele', () => {
        const target = flowTarget(user, 7);
        expect(target).toMatchObject({ ownCourse: true, loggedIn: true, entrySemester: '2020.1' });
    });

    test('no verão mantém o período do semestre anterior para o próprio curso', () => {
        setSystemTime(new Date('2026-12-21T12:00:00-03:00'));
        expect(flowTarget({ ...user, entry_semester: '2025.1' }, 7)).toMatchObject({
            ownCourse: true,
            entrySemester: '2025.1',
            currentPeriod: 4
        });
        expect(flowTarget(user, 8)).toMatchObject({
            ownCourse: false,
            entrySemester: '2026.4',
            currentPeriod: null
        });
    });

    test('outro curso usa o semestre atual e não calcula período', () => {
        const target = flowTarget(user, 8);
        expect(target.ownCourse).toBe(false);
        expect(target.currentPeriod).toBeNull();
    });

    test('a escolha manual prevalece sobre a oficial e a oficial só vale para o próprio curso', () => {
        const profile = { ...user, curriculum_sigaa_id: 12 };
        expect(flowTarget(profile, 7).matrixId).toBe(12);
        expect(flowTarget(profile, 7, 19).matrixId).toBe(19);
        expect(flowTarget(profile, 8).matrixId).toBeUndefined();
        expect(flowTarget(user, 7).matrixId).toBeUndefined();
    });

    test('após o calendário mantém a consulta pública e o ingresso do aluno', () => {
        const last = listSemesters().reduce((a, b) => (a.period.end > b.period.end ? a : b));
        setSystemTime(new Date(`${last.period.end}T23:59:59-03:00`).getTime() + 1000);
        expect(flowTarget(null, 7).entrySemester).toBe(last.semester);
        expect(flowTarget(user, 8).entrySemester).toBe(last.semester);
        expect(flowTarget(user, 7).entrySemester).toBe('2020.1');
    });

    test('visitante não tem curso próprio', () => {
        expect(flowTarget(null, 7)).toMatchObject({ ownCourse: false, loggedIn: false });
    });
});
