import type { PlannedClass } from '../lib/planned-schedule.ts';
import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type EnrollmentRequest = components['schemas']['EnrollmentRequest'];

export const enrollmentRequest = (items: readonly PlannedClass[]): EnrollmentRequest => ({
    classrooms: items.map(({ code, number, semester }) => ({ code, number, semester }))
});

export const useRequestEnrollment = () =>
    api.useMutation('post', '/me/enrollments', { networkMode: 'always', retry: false, gcTime: 0 });
