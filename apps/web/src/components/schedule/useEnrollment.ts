import type { FullSchedule, PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { getStudentEnrollment } from '@followw/core/calendar.ts';
import { classKey, updateVacationReceipt } from '@followw/core/lib/planned-schedule.ts';
import {
    enrollmentRequest,
    useRequestEnrollment,
    type VacationReceipt,
    vacationReceiptOptions
} from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { toast } from '#/components/ui/toast';
import { markSubmitted } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

/** A grade ou o resultado da solicitação. */
export type EnrollmentStep = 'view' | 'done';

export interface SubmittedEnrollment {
    semester: string;
    submittedAt: string;
    items: PlannedClass[];
}

function submittedEnrollment({ items }: FullSchedule): SubmittedEnrollment | null {
    const pending = items.filter((item) => item.submitted_at && item.status === 'pending');
    const submittedAt = pending
        .map(({ submitted_at }) => submitted_at ?? '')
        .toSorted()
        .at(-1);
    return submittedAt ? { semester: pending[0].semester, submittedAt, items: pending } : null;
}

function enrollmentError(error: unknown) {
    if (!error) return null;
    if (
        error instanceof ApiError &&
        [404, 422].includes(error.status) &&
        typeof error.detail === 'string'
    )
        return error.detail;
    return 'Não foi possível confirmar o envio. Confira o SIGAA antes de tentar novamente.';
}

/** O que muda na matrícula com a grade à vista e as solicitações em processamento. */
export function useEnrollment(schedule: FullSchedule) {
    const queryClient = useQueryClient();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const semester = getStudentEnrollment(user?.status)?.semester;
    const current = schedule.items.filter((item) => item.semester === semester);
    const items = user ? current.filter((item) => !item.status) : [];
    const removals = semester ? schedule.removals : [];
    const [selected, setStep] = useState<EnrollmentStep>('view');
    const request = useRequestEnrollment();

    const submitted = user ? submittedEnrollment(schedule) : null;
    const step = submitted ? selected : 'view';

    const { data } = request;
    const message = data?.partial_error
        ? `Atualização parcial. Retiradas confirmadas: ${data.removed.length}. Solicitações confirmadas: ${data.classrooms.length}. ${data.partial_error} Confira a grade antes de continuar.`
        : enrollmentError(request.error);

    const submit = async () => {
        if (!user) return false;
        const { registration } = user;
        const sameAccount = () =>
            queryClient.getQueryData(meQueryOptions.queryKey)?.registration === registration;
        const queryKey = vacationReceiptOptions.queryKey;
        const result = await request
            .mutateAsync({ body: enrollmentRequest(items, removals) })
            .catch((error: unknown) => {
                if (
                    sameAccount() &&
                    !(error instanceof ApiError && [404, 422].includes(error.status))
                )
                    void queryClient.invalidateQueries({ queryKey });
            });
        if (!result || !sameAccount()) return false;

        const addedKeys = new Set(result.classrooms.map(classKey));
        const removedKeys = new Set(result.removed.map(classKey));
        const added = items.filter((item) => addedKeys.has(classKey(item)));
        const removed = removals.filter((item) => removedKeys.has(classKey(item)));
        markSubmitted(added, removed, result.submitted_at);
        queryClient.setQueryData<VacationReceipt>(queryKey, (old) =>
            updateVacationReceipt(old, added, removed)
        );
        void queryClient.invalidateQueries({ queryKey });
        if (result.partial_error) return false;
        setStep(added.length ? 'done' : 'view');
        if (!added.length) toast.add({ type: 'success', title: 'Matrícula atualizada' });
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
        result: current.filter((item) => !item.status || item.status === 'pending'),
        hasChanges: items.length > 0 || removals.length > 0,
        isPending: request.isPending,
        message
    };
}

export type Enrollment = ReturnType<typeof useEnrollment>;
