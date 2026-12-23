import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { getStudentEnrollment } from '@followw/core/calendar.ts';
import {
    addError,
    canRemove,
    classKey,
    fullSchedule,
    scheduleConflictFinder
} from '@followw/core/lib/planned-schedule.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useRestrictedClassrooms } from '#/components/schedule/useRestrictedClassrooms';
import { useStudentClassrooms } from '#/components/schedule/useStudentClassrooms';
import { toast } from '#/components/ui/toast';
import {
    addPlanned,
    markRemoving,
    pruneStaleRemovals,
    removePlanned
} from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

export function usePlannedSchedule(loadReceipt = false) {
    const { classrooms, planned } = useStudentClassrooms(loadReceipt);
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const studentStatus = user?.status;
    const openSemester = user ? getStudentEnrollment(studentStatus)?.semester : undefined;
    useEffect(() => {
        if (user) pruneStaleRemovals(openSemester);
    }, [user, openSemester]);
    const schedule = useMemo(
        () => fullSchedule(classrooms, planned, studentStatus),
        [classrooms, planned, studentStatus]
    );
    const { items } = schedule;
    const isRestricted = useRestrictedClassrooms();
    const findConflict = useMemo(() => scheduleConflictFinder(items), [items]);
    const maxHours = user?.period_max_workload ?? null;
    const find = (item: PlannedClass) => items.find((entry) => classKey(entry) === classKey(item));

    const toggle = (item: PlannedClass) => {
        const entry = find(item);
        if (entry) {
            if (!canRemove(entry, studentStatus)) return;
            if (entry.status) markRemoving(entry);
            else removePlanned([entry]);
            return;
        }
        const description = addError(items, item, maxHours);
        if (description) {
            toast.add({
                id: 'schedule-conflict',
                type: 'warning',
                title: 'Não foi possível adicionar à grade',
                description
            });
        } else addPlanned(item);
    };

    return { ...schedule, maxHours, studentStatus, find, toggle, isRestricted, findConflict };
}
