import { focusManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import type { OwnedBadge } from '../queries/followw-profile.ts';
import type { UserProfile } from '../queries/me.ts';
import type { components } from '../queries/schema.gen.ts';

import { getCurrentSemester } from '../calendar.ts';
import { ApiError } from '../queries/errors.ts';
import {
    isWrappedSynced,
    wrappedCachedQueryOptions,
    wrappedProgressQueryOptions,
    wrappedQueryOptions,
    type WrappedProgress,
    type WrappedSummary
} from '../queries/wrapped.ts';
import { coursePeriod, titleCase } from './profile.ts';

type Grade = components['schemas']['Grade'];
type ApiPerson = components['schemas']['Person'];
type ApiSubject = components['schemas']['SubjectAttendance'];

export interface WrappedSubject {
    id: string;
    code: string;
    name: string;
    presences: number;
    absences: number;
    absenceRate: number;
}

export interface WrappedPerson {
    key: string;
    name: string;
    photo: string | null;
    classrooms: number;
    // horas-aula com presença nas turmas em comum
    hours: number;
    subjects: string[];
}

export interface WrappedWeekday {
    weekday: number;
    presences: number;
    absences: number;
}

export type PersonaKey = components['schemas']['Persona'];

export interface Wrapped {
    year: number;
    partialMembers?: boolean;
    // ano na UnB contando o de ingresso
    campusYear: number | null;
    firstName: string;
    photo: string | null;
    course: string | null;
    // semestre atual do curso, como no perfil
    period: number | null;
    subjects: {
        count: number;
        hours: number;
        semesters: string[];
    };
    attendance: {
        lessons: number;
        presences: number;
        absences: number;
        hours: number;
        percentage: number;
        morning: number;
        night: number;
        weekdays: WrappedWeekday[];
        // um ou dois dias empatados nas faltas
        toughestWeekdays: number[];
    } | null;
    leastLoved: WrappedSubject[];
    mostLoved: WrappedSubject | null;
    professors: WrappedPerson[];
    classmates: { total: number; top: WrappedPerson[] } | null;
    grades: {
        counts: { grade: Grade; count: number }[];
        total: number;
        best: string[];
        pending: number;
    } | null;
    // integralização atual do curso no perfil
    integralization: number | null;
    // integralização antes e depois do ano, com as matérias em curso previstas
    courseProgress: { start: number; end: number; hours: number } | null;
    // percentis frente aos colegas do mesmo curso ou semestre
    comparisons?: {
        integralizationPercentile: number | null;
        attendanceHoursPercentile: number | null;
        ssPercentile: number | null;
    } | null;
    persona: { key: PersonaKey } & PersonaText;
    unlockedPersonas: Wrapped['persona'][];
    // emblemas das personas desbloqueadas que ainda dá para resgatar
    badges: WrappedBadge[];
    badgeClaimed: boolean;
    claimedBadge?: OwnedBadge;
}

export type WrappedBadge = components['schemas']['BadgeView'];

type PersonaText = { title: string; description: string; criterion: string };

const PERSONAS: Record<PersonaKey, PersonaText> = {
    majestade_ss: {
        title: 'Majestade do SS',
        description: '6 pra eles é muito, 10 pra gente é pouco',
        criterion: 'Receba SS em mais de 60% das menções do ano.'
    },
    foguete: {
        title: 'Foguete da Integralização',
        description: 'Você não tem ré',
        criterion: 'Integralize pelo menos 20% no ano.'
    },
    multitarefas: {
        title: 'Multitarefas',
        description: 'Descansa só quando formar',
        criterion: 'Curse mais de 6 matérias diferentes no mesmo semestre.'
    },
    inabalavel: {
        title: 'Presença Inabalável',
        description: 'Se a cadeira tivesse dono, teria seu nome.',
        criterion: 'Tenha 95% ou mais de frequência no ano.'
    },
    sabado: {
        title: 'Lenda do Sábado',
        description: 'Ninguém te chama pra sair na sexta...',
        criterion: 'Tenha pelo menos uma matéria aos sábados.'
    },
    quase_la: {
        title: 'Quase Lá',
        description: 'A formatura já dá pra ver daqui.',
        criterion: 'Chegue a pelo menos 90% de integralização.'
    },
    matinal: {
        title: 'Alma Matinal',
        description: 'O despertador das 7h já te chama pelo nome.',
        criterion:
            'Tenha pelo menos 20 aulas antes das 8h30 com 60% ou mais de presença contabilizada.'
    },
    noturna: {
        title: 'Alma Noturna',
        description: 'Quando o campus esvazia, seu dia ganha um segundo turno.',
        criterion:
            'Tenha pelo menos 20 aulas a partir das 18h com 60% ou mais de presença contabilizada.'
    },
    estrategista: {
        title: 'Mestre das Faltas',
        description: 'Cada falta foi milimetricamente planejada.',
        criterion: 'Termine o ano com 80% de frequência ou menos.'
    },
    maratona: {
        title: 'Maratona Acadêmica',
        description: 'Correndo contra o tempo',
        criterion: 'Some pelo menos 600 horas no ano.'
    },
    social: {
        title: 'Ímã de Gente',
        description: 'Toda turma tem um rosto conhecido, e geralmente é o seu.',
        criterion: 'Divida turma com pelo menos 400 colegas diferentes no ano.'
    },
    constante: {
        title: 'Ritmo Constante',
        description: 'Sem alarde, você foi lá e fez acontecer.',
        criterion: 'Curse matérias no ano sem desbloquear outra personalidade.'
    }
};

const subject = (item: ApiSubject): WrappedSubject => ({
    id: item.classroom_id,
    code: item.code,
    name: titleCase(item.name),
    presences: item.presences,
    absences: item.absences,
    absenceRate: item.absence_rate
});

const person = (item: ApiPerson): WrappedPerson => ({
    ...item,
    name: titleCase(item.name),
    subjects: item.subjects.map(titleCase)
});

/** Curso e semestre como no perfil: "Engenharia de Software · 5º semestre". */
export function wrappedCourseLabel({ course, period }: Pick<Wrapped, 'course' | 'period'>) {
    const parts = [course, period != null && `${period}º semestre`].filter(Boolean);
    return parts.length ? parts.join(' · ') : null;
}

export function previewPersona(key: PersonaKey): Wrapped['persona'] {
    return { key, ...PERSONAS[key] };
}

/** A retrospectiva da API com nomes legíveis e os textos da personalidade. */
export function toWrapped(summary: WrappedSummary, user: UserProfile): Wrapped {
    const { attendance, classmates, grades } = summary;
    return {
        year: summary.year,
        partialMembers: summary.partial_members,
        campusYear: summary.campus_year,
        firstName: titleCase(user.name.split(/\s+/)[0] ?? user.name),
        photo: user.photo,
        course: user.course ? titleCase(user.course.name) : null,
        period: coursePeriod(user.entry_semester, getCurrentSemester()?.semester),
        subjects: summary.subjects,
        attendance: attendance && {
            ...attendance,
            toughestWeekdays: attendance.toughest_weekdays
        },
        leastLoved: summary.least_loved.map(subject),
        mostLoved: summary.most_loved ? subject(summary.most_loved) : null,
        professors: summary.professors.map(person),
        classmates: classmates && { total: classmates.total, top: classmates.top.map(person) },
        grades: grades && { ...grades, best: grades.best.map(titleCase) },
        integralization: user.integralization,
        courseProgress: summary.course_progress,
        comparisons: summary.comparisons
            ? {
                  integralizationPercentile: summary.comparisons.integralization_percentile ?? null,
                  attendanceHoursPercentile:
                      summary.comparisons.attendance_hours_percentile ?? null,
                  ssPercentile: summary.comparisons.ss_percentile ?? null
              }
            : null,
        persona: previewPersona(summary.persona),
        unlockedPersonas: (summary.unlocked_personas?.length
            ? summary.unlocked_personas
            : [summary.persona]
        ).map(previewPersona),
        badges: summary.badges,
        badgeClaimed: summary.badge_claimed,
        claimedBadge: summary.claimed_badge ?? undefined
    };
}

// retrospectiva fixa em 2026 (2026.1 e 2026.2), independente da data
export const WRAPPED_YEAR = 2026;
export const wrappedYear = () => WRAPPED_YEAR;

export const WRAPPED_POLL_MS = 1000;
const STALL_MS = 120_000;

type Failure = { status: 'error'; processing: boolean };
type Loading = { status: 'loading'; progress: WrappedProgress | null };

export type WrappedSummaryState =
    | Loading
    | Failure
    | { status: 'success'; summary: WrappedSummary };

export type WrappedState = Loading | Failure | { status: 'success'; wrapped: Wrapped };

/**
 * A retrospectiva do ano, uma vez por aba. Tenta só o cache da API junto com o progresso;
 * se faltar turma ou menção, espera sincronizar e busca de novo.
 */
export function useWrappedSummary({ poll = true } = {}): WrappedSummaryState {
    const [stalled, setStalled] = useState(false);
    const queryClient = useQueryClient();
    const options = wrappedQueryOptions();
    const cachedOptions = wrappedCachedQueryOptions();
    const progressOptions = wrappedProgressQueryOptions();
    const previous = queryClient.getQueryData<WrappedSummary>(options.queryKey);
    const hasSummary = previous !== undefined;
    const instant = useQuery({
        ...cachedOptions,
        enabled: !hasSummary,
        refetchOnMount: false,
        refetchOnWindowFocus: false
    });
    const cached = instant.data !== undefined || hasSummary;
    const progress = useQuery({
        ...progressOptions,
        enabled: !cached && !stalled,
        refetchOnWindowFocus: false,
        refetchInterval: ({ state }) =>
            poll && state.status !== 'error' && !isWrappedSynced(state.data)
                ? WRAPPED_POLL_MS
                : false
    });
    const synced = isWrappedSynced(progress.data);
    const refreshPartial = poll && Boolean(instant.data?.partial_members && instant.isStale);
    const current = previous ?? instant.data;
    const summary = useQuery({
        ...options,
        queryFn: async (context) => {
            if (current?.partial_members) {
                // O progresso reagenda os participantes pelo worker, respeitando a pausa.
                const fresh = await queryClient.query({
                    ...progressOptions,
                    staleTime: 0,
                    retry: false
                });
                if (!isWrappedSynced(fresh)) return current;
            }
            return options.queryFn(context);
        },
        retry: false,
        enabled: hasSummary || (synced && !cached) || refreshPartial,
        refetchOnMount: poll,
        refetchOnWindowFocus: poll
    });
    const failed = stalled || (synced ? summary.isLoadingError : progress.isError);
    const watching = useSyncExternalStore(
        (callback) => focusManager.subscribe(callback),
        () => poll && !cached && !failed && focusManager.isFocused(),
        () => false
    );

    // A aba oculta pausa o polling e não deve contar como tempo sem progresso.
    useEffect(() => {
        if (!watching || isWrappedSynced(progress.data)) return undefined;
        const timer = setTimeout(() => setStalled(true), STALL_MS);
        return () => clearTimeout(timer);
    }, [watching, progress.data]);

    const data = summary.data ?? instant.data;
    if (data) return { status: 'success', summary: data };
    if (failed) {
        const error = synced ? summary.error : progress.error;
        return { status: 'error', processing: error instanceof ApiError && error.isConflict };
    }
    return { status: 'loading', progress: progress.data ?? null };
}

/** A retrospectiva do ano, montada pela API a partir de todas as turmas do ano. */
export function useWrapped(user: UserProfile): WrappedState {
    const state = useWrappedSummary();
    const summary = state.status === 'success' ? state.summary : null;
    const wrapped = useMemo(() => summary && toWrapped(summary, user), [summary, user]);
    if (wrapped) return { status: 'success', wrapped };
    return state.status === 'success' ? { status: 'loading', progress: null } : state;
}
