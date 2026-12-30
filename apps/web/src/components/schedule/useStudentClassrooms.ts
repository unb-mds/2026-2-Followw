import { vacationReceiptSemester } from '@followw/core/calendar.ts';
import { studentClassrooms } from '@followw/core/lib/planned-schedule.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { toast } from '#/components/ui/toast';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

const isEnrollmentProcessing = (error: unknown) => error instanceof ApiError && error.isConflict;

/** Turmas do estudante, a mesma lista para `/turmas` e para as travadas da grade. */
export function useStudentClassrooms(loadReceipt = true, { hideEmptyToast = false } = {}) {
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
        error: receiptError,
        isFetching: fetchingReceipt,
        refetch: refetchReceipt
    } = useQuery({
        ...vacationReceiptOptions,
        enabled: receiptEnabled
    });
    const receiptProcessing = receiptEnabled && isEnrollmentProcessing(receiptError);
    const retryReceipt =
        receiptEnabled && receiptFailed && !receiptProcessing ? refetchReceipt : undefined;
    const currentReceipt = receipt?.semester === semester ? receipt : undefined;
    const classrooms = useMemo(
        () => (user ? studentClassrooms(data ?? [], planned, currentReceipt) : []),
        [user, data, planned, currentReceipt]
    );
    const hideToast = hideEmptyToast && !isPending && classrooms.length === 0;
    useEffect(() => {
        if ((!retryReceipt && !receiptProcessing) || fetchingReceipt || isLoadingError || hideToast)
            return undefined;
        const id = toast.add({
            id: 'vacation-receipt',
            type: 'warning',
            ...(receiptProcessing
                ? {
                      title: 'Matrículas em processamento no SIGAA.',
                      description: 'O comprovante volta a ficar disponível após o resultado.'
                  }
                : {
                      title: 'Não foi possível atualizar as matrículas de férias.',
                      description: 'A grade pode estar incompleta.',
                      actionProps: {
                          children: 'Tentar novamente',
                          onClick: () => void retryReceipt?.()
                      }
                  })
        });
        return () => toast.close(id);
    }, [retryReceipt, receiptProcessing, fetchingReceipt, isLoadingError, hideToast]);
    return {
        classrooms,
        planned,
        isPending,
        isReceiptPending: receiptEnabled && isReceiptPending,
        receiptProcessing,
        retryReceipt,
        isLoadingError,
        refetch
    };
}
