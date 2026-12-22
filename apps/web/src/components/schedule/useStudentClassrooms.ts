import { studentClassrooms } from '@followw/core/lib/planned-schedule.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

/** Turmas do estudante, a mesma lista para `/turmas` e para as travadas da grade. */
export function useStudentClassrooms() {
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
    const classrooms = useMemo(
        () => (user ? studentClassrooms(data ?? [], planned) : []),
        [user, data, planned]
    );
    return { classrooms, planned, isPending, isLoadingError, refetch };
}
