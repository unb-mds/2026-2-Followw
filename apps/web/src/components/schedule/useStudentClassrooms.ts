import { vacationReceiptSemester } from '@followw/core/calendar.ts';
import { studentClassrooms } from '@followw/core/lib/planned-schedule.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

/** Turmas do estudante, a mesma lista para `/turmas` e para as travadas da grade. */
export function useStudentClassrooms(loadReceipt = true) {
    const planned = useSyncExternalStore(
        plannedSchedule.subscribe,
        plannedSchedule.getSnapshot,
        plannedSchedule.getServerSnapshot
    );
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { data, isPending, isLoadingError, refetch } = useQuery({
        ...allClassroomsQueryOptions,
        enabled: Boolean(user)
    });
    const semester = user && vacationReceiptSemester();
    const receiptEnabled = Boolean(semester && loadReceipt);
    const { data: receipt, isPending: isReceiptPending } = useQuery({
        ...vacationReceiptOptions,
        enabled: receiptEnabled
    });
    const currentReceipt = receipt?.semester === semester ? receipt : undefined;
    const classrooms = useMemo(
        () => (user ? studentClassrooms(data ?? [], planned, currentReceipt) : []),
        [user, data, planned, currentReceipt]
    );
    return {
        classrooms,
        planned,
        isPending,
        isReceiptPending: receiptEnabled && isReceiptPending,
        isLoadingError,
        refetch
    };
}
