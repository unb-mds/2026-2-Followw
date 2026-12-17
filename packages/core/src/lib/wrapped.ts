import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import type { UserProfile } from '../queries/me.ts';
import type { components } from '../queries/schema.gen.ts';

import {
    isWrappedSynced,
    wrappedProgressQueryOptions,
    wrappedQueryOptions,
    type WrappedProgress,
    type WrappedSummary
} from '../queries/wrapped.ts';
import { titleCase, unitLabel } from './profile.ts';
import { nowInBrasilia } from './schedule.ts';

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
    // ano na UnB contando o de ingresso
    campusYear: number | null;
    firstName: string;
    photo: string | null;
    course: string | null;
    subjects: {
        count: number;
        hours: number;
        semesters: string[];
        units: { name: string; count: number }[];
    };
    attendance: {
        lessons: number;
        presences: number;
        absences: number;
        cancelled: number;
        hours: number;
        percentage: number;
        morning: number;
        night: number;
        longestStreak: number;
        weekdays: WrappedWeekday[];
        toughestWeekday: number | null;
    } | null;
    leastLoved: WrappedSubject[];
    mostLoved: WrappedSubject | null;
    professors: WrappedPerson[];
    classmates: { total: number; top: WrappedPerson[] } | null;
    posts: {
        materials: number;
        news: number;
        assessments: number;
        chattiest: { name: string; count: number } | null;
    } | null;
    grades: {
        counts: { grade: Grade; count: number }[];
        total: number;
        best: string[];
        pending: number;
    } | null;
    // integralização antes e depois do ano, com as matérias em curso previstas
    courseProgress: { start: number; end: number; hours: number; projected: boolean } | null;
    persona: { key: PersonaKey } & PersonaText;
    unlockedPersonas: Wrapped['persona'][];
}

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
        criterion: 'Tenha presença contabilizada em pelo menos 60% das suas aulas antes das 8h30.'
    },
    noturna: {
        title: 'Alma Noturna',
        description: 'Quando o campus esvazia, seu dia ganha um segundo turno.',
        criterion: 'Tenha presença contabilizada em pelo menos 60% das suas aulas a partir das 18h.'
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

export function previewPersona(key: PersonaKey): Wrapped['persona'] {
    return { key, ...PERSONAS[key] };
}

/** A retrospectiva da API com nomes legíveis e os textos da personalidade. */
export function toWrapped(summary: WrappedSummary, user: UserProfile): Wrapped {
    const { attendance, classmates, posts, grades } = summary;
    return {
        year: summary.year,
        campusYear: summary.campus_year,
        firstName: titleCase(user.name.split(/\s+/)[0] ?? user.name),
        photo: user.photo,
        course: user.course ? titleCase(user.course.name) : null,
        subjects: {
            ...summary.subjects,
            units: summary.subjects.units.map(({ unit, count }) => ({
                name: unit.code ?? unitLabel(unit),
                count
            }))
        },
        attendance: attendance && {
            ...attendance,
            longestStreak: attendance.longest_streak,
            toughestWeekday: attendance.toughest_weekday
        },
        leastLoved: summary.least_loved.map(subject),
        mostLoved: summary.most_loved ? subject(summary.most_loved) : null,
        professors: summary.professors.map(person),
        classmates: classmates && { total: classmates.total, top: classmates.top.map(person) },
        posts: posts && {
            ...posts,
            chattiest: posts.chattiest && {
                ...posts.chattiest,
                name: titleCase(posts.chattiest.name)
            }
        },
        grades: grades && { ...grades, best: grades.best.map(titleCase) },
        courseProgress: summary.course_progress,
        persona: previewPersona(summary.persona),
        unlockedPersonas: (summary.unlocked_personas?.length
            ? summary.unlocked_personas
            : [summary.persona]
        ).map(previewPersona)
    };
}

export const wrappedYear = (today = nowInBrasilia().date) => Number(today.slice(0, 4));

// consulta o progresso enquanto falta turma no cache da API
export const WRAPPED_POLL_MS = 1000;
// sem turma nova nesse tempo, o sync emperrou
export const WRAPPED_STALL_MS = 60_000;

type Loading = { status: 'loading'; progress: WrappedProgress | null };

export type WrappedSummaryState =
    | Loading
    | { status: 'error' }
    | { status: 'success'; summary: WrappedSummary };

export type WrappedState = Loading | { status: 'error' } | { status: 'success'; wrapped: Wrapped };

/** Espera todas as turmas do ano no cache da API e então busca a retrospectiva, uma vez por aba. */
export function useWrappedSummary(year = wrappedYear()): WrappedSummaryState {
    const queryClient = useQueryClient();
    const options = wrappedQueryOptions(year);
    const progressOptions = wrappedProgressQueryOptions(year);
    const cached = queryClient.getQueryData(options.queryKey) !== undefined;
    // quantas turmas havia quando o sync parou de avançar
    const [stalledAt, setStalledAt] = useState<number>();
    const stalled =
        stalledAt !== undefined &&
        stalledAt ===
            (queryClient.getQueryData<WrappedProgress>(progressOptions.queryKey)?.synced ?? -1);
    const progress = useQuery({
        ...progressOptions,
        enabled: !cached && !stalled,
        refetchInterval: (query) => (isWrappedSynced(query.state.data) ? false : WRAPPED_POLL_MS)
    });
    const synced = isWrappedSynced(progress.data);
    const summary = useQuery({ ...options, enabled: synced });

    const count = progress.data?.synced ?? -1;
    const waiting = !cached && !synced && !stalled;
    useEffect(() => {
        if (!waiting) return undefined;
        const timer = setTimeout(() => setStalledAt(count), WRAPPED_STALL_MS);
        return () => clearTimeout(timer);
    }, [waiting, count]);

    if (summary.data) return { status: 'success', summary: summary.data };
    if (stalled || progress.isLoadingError || summary.isLoadingError) return { status: 'error' };
    return { status: 'loading', progress: progress.data ?? null };
}

/** A retrospectiva do ano, montada pela API a partir de todas as turmas do ano. */
export function useWrapped(user: UserProfile, today = nowInBrasilia().date): WrappedState {
    const state = useWrappedSummary(wrappedYear(today));
    const summary = state.status === 'success' ? state.summary : null;
    const wrapped = useMemo(() => summary && toWrapped(summary, user), [summary, user]);
    if (wrapped) return { status: 'success', wrapped };
    return state.status === 'success' ? { status: 'loading', progress: null } : state;
}
