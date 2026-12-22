import type { FullSchedule, PlannedClass } from '@followw/core/lib/planned-schedule.ts';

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
    removed: PlannedClass[];
}

function submittedEnrollment({ items, removed }: FullSchedule): SubmittedEnrollment | null {
    const pending = items.filter((item) => item.submitted_at && item.status === 'pending');
    const changes = [...pending, ...removed];
    const submittedAt = changes
        .map(({ submitted_at, removed_at }) => removed_at ?? submitted_at ?? '')
        .toSorted()
        .at(-1);
    return submittedAt
        ? { semester: changes[0].semester, submittedAt, items: pending, removed }
        : null;
}

/** O que muda na matrícula com a grade à vista e as solicitações em processamento. */
export function useEnrollment(schedule: FullSchedule) {
    const queryClient = useQueryClient();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const semester = getOpenEnrollment()?.semester;
    const current = schedule.items.filter((item) => item.semester === semester);
    const items = user ? current.filter((item) => !item.status) : [];
    const { removals } = schedule;
    const [selected, setStep] = useState<EnrollmentStep>('view');
    const request = useRequestEnrollment();

    const submitted = user ? submittedEnrollment(schedule) : null;
    const step = submitted ? selected : 'view';

    /** Resolve `true` quando a solicitação foi enviada; a falha aparece por `isError`. */
    const submit = async () => {
        if (!user) return false;
        const { registration } = user;
        const result = await request
            .mutateAsync({ body: enrollmentRequest(items, removals) })
            .catch(noop);
        const account = queryClient.getQueryData(meQueryOptions.queryKey);
        if (!result || account?.registration !== registration) return false;
        markSubmitted(items, removals, result.submitted_at);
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
        /** Novas turmas a solicitar. */
        items,
        /** Turmas em processamento a retirar. */
        removals,
        /** Como a solicitação fica depois de confirmar. */
        result: current.filter((item) => item.status !== 'enrolled'),
        hasChanges: items.length > 0 || removals.length > 0,
        isPending: request.isPending,
        isError: request.isError
    };
}

export type Enrollment = ReturnType<typeof useEnrollment>;
