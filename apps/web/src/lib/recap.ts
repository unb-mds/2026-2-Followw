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
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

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
        queries: attendance
            ? own.map((classroom) => ({
                  ...classroomFrequencyQueryOptions(classroom.id),
                  // o recap não espera novas tentativas: sem resposta, sai sem a presença
                  retry: false
              }))
            : []
    });
    const answered = frequencies.filter((item) => !item.isLoading).length;
    const loading = active && (classrooms.isLoading || answered < frequencies.length);
    // com uma turma sem resposta, a porcentagem sairia só de parte do mês
    const complete = frequencies.every((item) => item.data !== undefined);
    const recap =
        active && !loading
            ? buildRecap({
                  classrooms: own.map((classroom) => ({
                      name: titleCase(classroom.subject.name),
                      semester: classroom.semester,
                      schedule: classroom.schedule ?? null
                  })),
                  lessons: complete ? frequencies.flatMap((item) => item.data?.lessons ?? []) : [],
                  month,
                  today,
                  minLessons: recapConfig.minLessons
              })
            : null;
    return {
        month,
        recap,
        loading,
        failed: classrooms.isError,
        /** Turmas do mês, para adiantar a frequência antes de o recap ser aberto. */
        classroomIds: own.map((item) => item.id),
        progress: { answered, total: frequencies.length }
    };
}

// deixa a tela de onde a pessoa está aparecer primeiro
const WARM_DELAY_MS = 1500;

/**
 * Busca a frequência em segundo plano, uma turma por vez (a sessão do SIGAA atende um pedido de
 * cada vez), para o recap abrir sem espera.
 */
export function useWarmAttendance(classroomIds: readonly string[]) {
    const queryClient = useQueryClient();
    const key = classroomIds.join(',');
    useEffect(() => {
        if (!key) return undefined;
        let stopped = false;
        const timer = setTimeout(() => {
            void key.split(',').reduce<Promise<unknown>>(
                (previous, id) =>
                    previous.then(() =>
                        stopped
                            ? undefined
                            : queryClient
                                  .query({
                                      ...classroomFrequencyQueryOptions(id),
                                      retry: false
                                  })
                                  .catch(() => undefined)
                    ),
                Promise.resolve()
            );
        }, WARM_DELAY_MS);
        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [key, queryClient]);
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
