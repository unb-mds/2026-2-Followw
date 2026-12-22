import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { getOpenEnrollment } from '@followw/core/calendar.ts';
import { enrollmentRequest, useRequestEnrollment } from '@followw/core/queries/enrollments.ts';
import { noop, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { markSubmitted } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

/** A grade ou o resultado da solicitação. */
export type EnrollmentStep = 'view' | 'done';

export interface SubmittedEnrollment {
    semester: string;
    submittedAt: string;
    items: PlannedClass[];
}

function submittedEnrollment(planned: readonly PlannedClass[]): SubmittedEnrollment | null {
    const items = planned.filter((item) => item.submitted_at && item.status === 'pending');
    const submittedAt = items
        .map(({ submitted_at }) => submitted_at ?? '')
        .toSorted()
        .at(-1);
    return submittedAt ? { semester: items[0].semester, submittedAt, items } : null;
}

/** Matrícula das turmas da grade à vista e as solicitações em processamento. */
export function useEnrollment(planned: readonly PlannedClass[]) {
    const queryClient = useQueryClient();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const semester = getOpenEnrollment()?.semester;
    const items = planned.filter((item) => item.semester === semester && !item.status);
    const [selected, setStep] = useState<EnrollmentStep>('view');
    const request = useRequestEnrollment();

    const submitted = user ? submittedEnrollment(planned) : null;
    const step = submitted ? selected : 'view';

    /** Resolve `true` quando a solicitação foi enviada; a falha aparece por `isError`. */
    const submit = async () => {
        if (!user) return false;
        const { registration } = user;
        const result = await request.mutateAsync({ body: enrollmentRequest(items) }).catch(noop);
        const account = queryClient.getQueryData(meQueryOptions.queryKey);
        if (!result || account?.registration !== registration) return false;
        markSubmitted(items, result.submitted_at);
        setStep('done');
        return true;
    };

    return {
        step,
        goTo: setStep,
        submit,
        reset: request.reset,
        submitted,
        semester,
        items: user ? items : [],
        isPending: request.isPending,
        isError: request.isError
    };
}

export type Enrollment = ReturnType<typeof useEnrollment>;
