import { describe, expect, test } from 'bun:test';

import { flowTarget } from '../../../src/lib/curriculum/target.ts';

const user = { course: { id: 7, name: 'Computação', shift: null }, entry_semester: '2020.1' };

describe('flowTarget', () => {
    test('usa a matriz oficial mesmo sem semestre de ingresso', () => {
        const target = flowTarget({ ...user, curriculum_sigaa_id: 12, entry_semester: null }, 7);
        expect(target).toMatchObject({ ownCourse: true, loggedIn: true, matrixId: 12 });
        expect(target.entrySemester).toBeUndefined();
    });

    test('outro curso pede a matriz mais recente e não calcula período', () => {
        const target = flowTarget(user, 8);
        expect(target.entrySemester).toBeUndefined();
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

    test('usa a previsão só no próprio curso e dá prioridade à matriz oficial', () => {
        const profile = { ...user, estimated_curriculum_sigaa_id: 15 };
        expect(flowTarget(profile, 7)).toMatchObject({ matrixId: 15, estimated: true });
        expect(flowTarget(profile, 8)).toMatchObject({ matrixId: undefined, estimated: false });
        expect(flowTarget({ ...profile, curriculum_sigaa_id: 20 }, 7)).toMatchObject({
            matrixId: 20,
            estimated: false
        });
    });

    test('visitante não tem curso próprio', () => {
        expect(flowTarget(null, 7).entrySemester).toBeUndefined();
        expect(flowTarget(null, 7)).toMatchObject({ ownCourse: false, loggedIn: false });
    });
});
