import { vacationReceiptSemester } from '@followw/core/calendar.ts';
import { studentClassrooms } from '@followw/core/lib/planned-schedule.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { toast } from '#/components/ui/toast';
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
    const {
        data: receipt,
        isPending: isReceiptPending,
        isError: receiptFailed,
        isFetching: fetchingReceipt,
        refetch: refetchReceipt
    } = useQuery({
        ...vacationReceiptOptions,
        enabled: receiptEnabled
    });
    const retryReceipt = receiptEnabled && receiptFailed ? refetchReceipt : undefined;
    useEffect(() => {
        if (!retryReceipt || fetchingReceipt || isLoadingError) return undefined;
        const id = toast.add({
            id: 'vacation-receipt',
            type: 'warning',
            title: 'Não foi possível atualizar as matrículas de férias.',
            description: 'A grade pode estar incompleta.',
            actionProps: { children: 'Tentar novamente', onClick: () => void retryReceipt() }
        });
        return () => toast.close(id);
    }, [retryReceipt, fetchingReceipt, isLoadingError]);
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
        retryReceipt,
        isLoadingError,
        refetch
    };
}
