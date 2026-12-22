import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { addError, classKey, fullSchedule } from '@followw/core/lib/planned-schedule.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useStudentClassrooms } from '#/components/schedule/useStudentClassrooms';
import { toast } from '#/components/ui/toast';
import { plannedSchedule, removePlanned } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

export function usePlannedSchedule() {
    const { classrooms, planned } = useStudentClassrooms();
    const items = useMemo(() => fullSchedule(classrooms, planned), [classrooms, planned]);
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const maxHours = user?.period_max_workload ?? null;
    const find = (item: PlannedClass) => items.find((entry) => classKey(entry) === classKey(item));

    const toggle = (item: PlannedClass) => {
        const entry = find(item);
        if (entry) {
            if (!entry.status) removePlanned([entry]);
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
        } else plannedSchedule.set([...planned, item]);
    };

    return { items, maxHours, find, toggle };
}
