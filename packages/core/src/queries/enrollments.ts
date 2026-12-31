import type { PlannedClass } from '../lib/planned-schedule.ts';
import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { ApiError } from './errors.ts';

export type EnrollmentRequest = components['schemas']['EnrollmentRequest'];
export type EnrollmentSubmission = components['schemas']['EnrollmentSubmission'];

const references = (items: readonly PlannedClass[]) =>
    items.map(({ code, number, semester }) => ({ code, number, semester }));

export const enrollmentRequest = (
    items: readonly PlannedClass[],
    removals: readonly PlannedClass[]
): EnrollmentRequest => ({ classrooms: references(items), removed: references(removals) });

export const useRequestEnrollment = () =>
    api.useMutation('post', '/me/enrollments', { networkMode: 'always', retry: false, gcTime: 0 });

const RESTRICTIONS_STALE_TIME = 12 * 60 * 60 * 1000;

/** Turmas de férias que o SIGAA não deixa o estudante solicitar; ficam salvas no navegador. */
export const vacationRestrictionsOptions = api.queryOptions(
    'get',
    '/me/enrollments/vacation/restrictions',
    { cache: 'no-store' },
    { staleTime: RESTRICTIONS_STALE_TIME, retry: false, retryOnMount: false }
);

export type VacationReceipt = components['schemas']['VacationReceipt'];

export const vacationReceiptOptions = api.queryOptions(
    'get',
    '/me/enrollments/vacation',
    { cache: 'no-store' },
    {
        staleTime: 60_000,
        retry: (count, error: unknown) =>
            count === 0 && error instanceof ApiError && error.status === 502,
        meta: { persist: false }
    }
);
