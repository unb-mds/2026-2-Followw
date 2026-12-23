import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import {
    addError,
    canRemove,
    classKey,
    fullSchedule,
    scheduleConflictFinder
} from '@followw/core/lib/planned-schedule.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useRestrictedClassrooms } from '#/components/schedule/useRestrictedClassrooms';
import { useStudentClassrooms } from '#/components/schedule/useStudentClassrooms';
import { toast } from '#/components/ui/toast';
import { addPlanned, markRemoving, removePlanned } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

export function usePlannedSchedule(loadReceipt = false) {
    const { classrooms, planned } = useStudentClassrooms(loadReceipt);
    const schedule = useMemo(() => fullSchedule(classrooms, planned), [classrooms, planned]);
    const { items } = schedule;
    const isRestricted = useRestrictedClassrooms();
    const findConflict = useMemo(() => scheduleConflictFinder(items), [items]);
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const maxHours = user?.period_max_workload ?? null;
    const find = (item: PlannedClass) => items.find((entry) => classKey(entry) === classKey(item));

    const toggle = (item: PlannedClass) => {
        const entry = find(item);
        if (entry) {
            if (!canRemove(entry)) return;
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

    return { ...schedule, maxHours, find, toggle, isRestricted, findConflict };
}
