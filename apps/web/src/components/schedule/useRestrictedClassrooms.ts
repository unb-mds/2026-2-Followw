import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { getStudentEnrollment } from '@followw/core/calendar.ts';
import { classKey } from '@followw/core/lib/planned-schedule.ts';
import { vacationRestrictionsOptions } from '@followw/core/queries/enrollments.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { meQueryOptions } from '#/queries/me';

/** Diz se o SIGAA barra a turma para o estudante; só a matrícula de férias informa isso. */
export function useRestrictedClassrooms() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const semester = user && getStudentEnrollment(user.status)?.semester;
    const { data } = useQuery({
        ...vacationRestrictionsOptions,
        enabled: Boolean(semester?.endsWith('.4'))
    });
    const restricted = useMemo(() => new Set(data?.map(classKey)), [data]);
    return useCallback((item: PlannedClass) => restricted.has(classKey(item)), [restricted]);
}
