import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type CourseCurriculum = components['schemas']['CourseCurriculum'];
export type CurriculumOption = components['schemas']['CurriculumOption'];
export type CurriculumSubject = components['schemas']['CurriculumSubject'];
export const shiftLabels: Record<NonNullable<CourseCurriculum['shift']>, string> = {
    D: 'Diurno',
    N: 'Noturno'
};

export function curriculumOptionsQuery(courseId: number) {
    return api.queryOptions('get', '/public/courses/{course_id}/curricula', {
        params: { path: { course_id: courseId } }
    });
}

/** Sem semestre a consulta fica desligada. */
export function curriculumQueryOptions(
    courseId: number,
    entrySemester?: string | null,
    matrixId?: number
) {
    return {
        ...api.queryOptions('get', '/public/courses/{course_id}/curriculum', {
            params: {
                path: { course_id: courseId },
                query: {
                    entry_semester: entrySemester ?? '',
                    ...(matrixId ? { curriculum_sigaa_id: matrixId } : { latest_active: true })
                }
            }
        }),
        enabled: Boolean(entrySemester)
    };
}
