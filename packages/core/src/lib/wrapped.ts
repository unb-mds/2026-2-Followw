import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { UserProfile } from '../queries/me.ts';
import type { components } from '../queries/schema.gen.ts';

import { wrappedQueryOptions, type WrappedSummary } from '../queries/wrapped.ts';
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
    persona: { key: PersonaKey; title: string; description: string };
}

type PersonaText = { title: string; description: string | ((summary: WrappedSummary) => string) };

const PERSONAS: Record<PersonaKey, PersonaText> = {
    quase_la: {
        title: 'Quase Lá',
        description: 'A formatura já dá pra ver daqui.'
    },
    majestade_ss: {
        title: 'Majestade do SS',
        description: '"6 pra eles é muito, 10 pra nós é pouco"'
    },
    foguete: {
        title: 'Foguete da Integralização',
        description: ({ course_progress: progress }) =>
            `Você avançou ${Math.round(progress ? progress.end - progress.start : 0)} pontos percentuais no curso este ano.`
    },
    sabado: {
        title: 'Lenda do Sábado',
        description: 'Teve aula no sábado e foi.'
    },
    inabalavel: {
        title: 'Presença Inabalável',
        description: 'Chuva, prova ou feriado emendado: nada tirou você da sala.'
    },
    matinal: {
        title: 'Alma Matinal',
        description: 'O despertador das 7h já te chama pelo nome.'
    },
    noturna: {
        title: 'Alma Noturna',
        description: 'Quando o campus esvazia, sua aula está só começando.'
    },
    social: {
        title: 'Ímã de Gente',
        description: 'Toda turma tem um rosto conhecido, e geralmente é o seu.'
    },
    estrategista: {
        title: 'Mestre das Faltas',
        description: 'Cada falta foi milimetricamente planejada.'
    },
    maratona: {
        title: 'Maratona Acadêmica',
        description: 'Carga horária de quem não sabe o que é semestre leve.'
    },
    constante: {
        title: 'Ritmo Constante',
        description: 'Sem alarde, você foi lá e fez acontecer.'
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

function persona(summary: WrappedSummary): Wrapped['persona'] {
    const { title, description } = PERSONAS[summary.persona];
    return {
        key: summary.persona,
        title,
        description: typeof description === 'function' ? description(summary) : description
    };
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
        persona: persona(summary)
    };
}

export const wrappedYear = (today = nowInBrasilia().date) => Number(today.slice(0, 4));

export type WrappedState =
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'success'; wrapped: Wrapped };

/** A retrospectiva do ano, montada pela API a partir de todas as turmas do ano. */
export function useWrapped(user: UserProfile, today = nowInBrasilia().date): WrappedState {
    const query = useQuery(wrappedQueryOptions(wrappedYear(today)));
    return useMemo((): WrappedState => {
        if (query.isError) return { status: 'error' };
        if (!query.data) return { status: 'loading' };
        return { status: 'success', wrapped: toWrapped(query.data, user) };
    }, [query.isError, query.data, user]);
}
