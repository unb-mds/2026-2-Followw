import type { CatalogSubject } from '@followw/core/queries/subjects.ts';

import { getCurrentSemester } from '@followw/core/calendar.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import {
    completedCodes,
    completedSubjectsQueryOptions
} from '@followw/core/queries/completed-subjects.ts';
import {
    currentCurriculumPeriod,
    takenCodes,
    withoutScheduleConflicts
} from '@followw/core/queries/subjects.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { usePlannedSchedule } from '#/components/schedule/usePlannedSchedule';
import { useSearchState } from '#/lib/search-params';
import { meQueryOptions } from '#/queries/me';

/** O que toda lista de matérias da busca compartilha: período, cursadas e conflitos ocultos. */
export function useSubjectListing() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const [{ hideConflicts }] = useSearchState();
    const { items } = usePlannedSchedule();
    const { data: history } = useQuery({ ...allClassroomsQueryOptions, enabled: Boolean(user) });
    const { data: completed } = useQuery({
        ...completedSubjectsQueryOptions,
        enabled: Boolean(user)
    });
    const taken = useMemo(
        () => (history && completed ? takenCodes(history, completedCodes(completed)) : null),
        [history, completed]
    );
    const planned = hideConflicts ? items : undefined;
    const visible = useCallback(
        (subjects: CatalogSubject[]) => withoutScheduleConflicts(subjects, planned),
        [planned]
    );
    return {
        currentPeriod: currentCurriculumPeriod(
            user?.entry_semester,
            getCurrentSemester()?.semester
        ),
        taken,
        visible
    };
}
