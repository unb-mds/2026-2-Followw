import type { FullSchedule, PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { getStudentEnrollment } from '@followw/core/calendar.ts';
import { classKey, updateVacationReceipt } from '@followw/core/lib/planned-schedule.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import {
    enrollmentRequest,
    useRequestEnrollment,
    type VacationReceipt,
    vacationReceiptOptions
} from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { toast } from '#/components/ui/toast';
import { markSubmitted } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

/** A grade ou o resultado da solicitação. */
export type EnrollmentStep = 'view' | 'done';

export interface SubmittedEnrollment {
    semester: string;
    submittedAt?: string;
    items: PlannedClass[];
}

function submittedEnrollment(
    { items }: FullSchedule,
    semester?: string
): SubmittedEnrollment | null {
    const pending = items.filter(
        (item) => item.status === 'pending' && (!semester || item.semester === semester)
    );
    if (!pending.length) return null;
    const targetSemester = semester ?? pending[0].semester;
    const inSemester = pending.filter((item) => item.semester === targetSemester);
    const submittedAt = inSemester
        .map(({ submitted_at }) => submitted_at)
        .filter((value): value is string => Boolean(value))
        .toSorted()
        .at(-1);
    return { semester: targetSemester, submittedAt, items: inSemester };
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
    const removals =
        user && semester ? schedule.removals.filter((item) => item.semester === semester) : [];
    const [selected, setStep] = useState<EnrollmentStep>('view');
    const submitting = useRef(false);
    const request = useRequestEnrollment();

    const submitted = user ? submittedEnrollment(schedule, semester) : null;
    const step = submitted ? selected : 'view';

    const { data } = request;
    const message = data?.partial_error
        ? `Atualização parcial. Retiradas confirmadas: ${data.removed.length}. Solicitações confirmadas: ${data.classrooms.length}. ${data.partial_error} Confira a grade antes de continuar.`
        : enrollmentError(request.error);

    const submit = async () => {
        if (!user || submitting.current) return false;
        submitting.current = true;
        const { registration } = user;
        const sameAccount = () =>
            queryClient.getQueryData(meQueryOptions.queryKey)?.registration === registration;
        const receiptKey = vacationReceiptOptions.queryKey;
        const classroomsKey = allClassroomsQueryOptions.queryKey;
        try {
            const result = await request
                .mutateAsync({ body: enrollmentRequest(items, removals) })
                .catch((error: unknown) => {
                    if (
                        sameAccount() &&
                        !(error instanceof ApiError && [404, 422].includes(error.status))
                    ) {
                        void queryClient.invalidateQueries({ queryKey: receiptKey });
                        void queryClient.invalidateQueries({ queryKey: classroomsKey });
                    }
                });
            if (!result || !sameAccount()) return false;

            const addedKeys = new Set(result.classrooms.map(classKey));
            const removedKeys = new Set(result.removed.map(classKey));
            const added = items.filter((item) => addedKeys.has(classKey(item)));
            const removed = removals.filter((item) => removedKeys.has(classKey(item)));
            markSubmitted(added, removed, result.submitted_at);
            queryClient.setQueryData<VacationReceipt>(receiptKey, (old) =>
                updateVacationReceipt(old, added, removed)
            );
            void queryClient.invalidateQueries({ queryKey: receiptKey });
            void queryClient.invalidateQueries({ queryKey: classroomsKey });
            if (result.partial_error) return false;
            setStep(added.length ? 'done' : 'view');
            if (!added.length) toast.add({ type: 'success', title: 'Matrícula atualizada' });
            return true;
        } finally {
            submitting.current = false;
        }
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
