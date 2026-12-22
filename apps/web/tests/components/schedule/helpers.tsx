import type { components } from '@followw/core/queries/schema.gen.ts';
import type { CatalogSubject, SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { mock } from 'bun:test';
import { useLayoutEffect } from 'react';

export const classroom: SubjectClassroom = {
    number: '01',
    semester: '2026.2',
    schedule: '35T23',
    room: null,
    professors: [],
    vacancies: 30,
    occupied: 10
};
export const subject: CatalogSubject = {
    code: 'FGA0108',
    name: 'Matemática Discreta 2',
    hours: 60,
    unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
    classrooms: [classroom]
};

export const user: components['schemas']['UserProfile'] = {
    name: 'Discente',
    registration: '202600001',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

/** O Base UI ignora o efeito de layout se outro teste o carregou sem DOM; devolve como restaurar. */
export async function mockLayoutEffect() {
    const { useIsoLayoutEffect } = await import('@base-ui/utils/useIsoLayoutEffect');
    const replace = (effect: typeof useIsoLayoutEffect) =>
        mock.module('@base-ui/utils/useIsoLayoutEffect', () => ({ useIsoLayoutEffect: effect }));
    await replace(useLayoutEffect);
    return () => replace(useIsoLayoutEffect);
}
