import type { CatalogSubject } from '@followw/core/queries/subjects.ts';

import { getCurrentSemester, getOfferSemesters } from '@followw/core/calendar.ts';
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
    const semester = getCurrentSemester()?.semester;
    // No verão, a primeira oferta é o próximo semestre regular.
    const reference = semester?.endsWith('.4') ? getOfferSemesters()[0] : semester;
    return {
        currentPeriod: currentCurriculumPeriod(user?.entry_semester, reference),
        taken,
        visible
    };
}
