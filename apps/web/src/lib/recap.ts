import { getSemester } from '@followw/core/calendar.ts';
import { titleCase } from '@followw/core/lib/profile.ts';
/** Liga o resumo do mês às turmas e à frequência que o aparelho já consulta. */
import { buildRecap } from '@followw/core/lib/recap/summary.ts';
import { recapHistory, recapMonth, shiftMonth } from '@followw/core/lib/recap/window.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import {
    allClassroomsQueryOptions,
    classroomFrequencyQueryOptions,
    countsInSemester,
    type Classroom
} from '@followw/core/queries/classrooms.ts';
import { useQueries, useQuery } from '@tanstack/react-query';

import { recapConfig } from '#/lib/recap-config';

const inMonth = (classroom: Classroom, month: string) => {
    const classes = getSemester(classroom.semester)?.classes;
    return (
        countsInSemester(classroom) &&
        classroom.status !== 'pending_enrollment' &&
        classes !== undefined &&
        classes.start < `${shiftMonth(month, 1)}-01` &&
        classes.end >= `${month}-01`
    );
};

/**
 * O resumo de um mês. Sem `requested`, é o da janela aberta; com ele, um mês do histórico.
 * A frequência só é buscada com `attendance`: o cartão do Início não precisa dela.
 */
export function useRecap({
    enabled,
    requested,
    attendance = false
}: {
    enabled: boolean;
    requested?: string;
    attendance?: boolean;
}) {
    const today = nowInBrasilia().date;
    const history = recapHistory(today, recapConfig.historyMonths, recapConfig);
    const month =
        requested === undefined
            ? recapMonth(today, recapConfig)
            : history.includes(requested)
              ? requested
              : null;
    const active = recapConfig.enabled && enabled && month !== null;
    const classrooms = useQuery({ ...allClassroomsQueryOptions, enabled: active });
    const own = active ? (classrooms.data ?? []).filter((item) => inMonth(item, month)) : [];
    const frequencies = useQueries({
        queries: own.map((classroom) => ({
            ...classroomFrequencyQueryOptions(classroom.id),
            enabled: attendance
        }))
    });
    const loading = active && (classrooms.isLoading || frequencies.some((item) => item.isLoading));
    const recap =
        active && !loading
            ? buildRecap({
                  classrooms: own.map((classroom) => ({
                      name: titleCase(classroom.subject.name),
                      semester: classroom.semester,
                      schedule: classroom.schedule ?? null
                  })),
                  lessons: frequencies.flatMap((item) => item.data?.lessons ?? []),
                  month,
                  today,
                  minLessons: recapConfig.minLessons
              })
            : null;
    return { month, recap, loading, failed: classrooms.isError };
}

/** Os meses revisáveis em que a pessoa teve turma. */
export function useRecapHistory(enabled: boolean) {
    const released = recapHistory(nowInBrasilia().date, recapConfig.historyMonths, recapConfig);
    const classrooms = useQuery({ ...allClassroomsQueryOptions, enabled });
    return {
        months: released.filter((month) =>
            (classrooms.data ?? []).some((classroom) => inMonth(classroom, month))
        ),
        loading: classrooms.isLoading,
        failed: classrooms.isError
    };
}

export function monthLabel(month: string) {
    const label = new Intl.DateTimeFormat('pt-BR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(new Date(`${month}-01T00:00:00Z`));
    return label.charAt(0).toUpperCase() + label.slice(1);
}
