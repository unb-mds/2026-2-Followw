import {
    useQueries,
    type QueryFunction,
    type QueryFunctionContext,
    type QueryKey,
    type UseQueryResult
} from '@tanstack/react-query';
import { useMemo } from 'react';

import type { UserProfile } from '../queries/me.ts';
import type { components } from '../queries/schema.gen.ts';

import {
    classroomFrequencyQueryOptions,
    classroomMembersQueryOptions,
    classroomPostsQueryOptions,
    countsInSemester,
    isEnrolled,
    semesterClassroomsQueryOptions,
    type Classroom,
    type ClassroomFrequency,
    type ClassroomPost
} from '../queries/classrooms.ts';
import { titleCase, unitLabel } from './profile.ts';
import { nowInBrasilia } from './schedule.ts';

type ClassroomMembers = components['schemas']['ClassroomMembers'];
type Grade = components['schemas']['Grade'];

export interface WrappedSources {
    year: number;
    today: string;
    user: UserProfile;
    classrooms: readonly Classroom[];
    frequencies: ReadonlyMap<string, ClassroomFrequency>;
    members: ReadonlyMap<string, ClassroomMembers>;
    posts: ReadonlyMap<string, readonly ClassroomPost[]>;
}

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
    lessons: number;
    subjects: string[];
}

export interface WrappedWeekday {
    weekday: number;
    presences: number;
    absences: number;
}

export type PersonaKey =
    | 'inabalavel'
    | 'matinal'
    | 'noturna'
    | 'explorador'
    | 'social'
    | 'estrategista'
    | 'maratona'
    | 'constante';

export interface Wrapped {
    year: number;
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
    grades: { counts: { grade: Grade; count: number }[]; total: number; best: string[] } | null;
    persona: { key: PersonaKey; title: string; description: string };
}

export const GRADES: readonly Grade[] = ['SS', 'MS', 'MM', 'MI', 'II', 'SR'];
const SCHOOL_DAYS = [1, 2, 3, 4, 5, 6];

const subjectName = (classroom: Classroom) => titleCase(classroom.subject.name);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function countBy<T>(items: Iterable<T>, keyOf: (item: T) => string | null | undefined) {
    const counts = new Map<string, number>();
    for (const item of items) {
        const key = keyOf(item);
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}

/** Junta turmas, frequências, membros e posts do ano numa retrospectiva. */
export function buildWrapped(sources: WrappedSources): Wrapped {
    const { year, today, user } = sources;
    const classrooms = sources.classrooms.filter(
        (classroom) => countsInSemester(classroom) && classroom.semester.startsWith(`${year}.`)
    );
    const ids = new Set(classrooms.map((classroom) => classroom.id));
    const byId = new Map(classrooms.map((classroom) => [classroom.id, classroom]));

    const subjects = subjectsSummary(classrooms);
    const perSubject = classrooms.flatMap((classroom) => {
        const frequency = sources.frequencies.get(classroom.id);
        return frequency ? [subjectAttendance(classroom, frequency, today)] : [];
    });
    const attendance = attendanceSummary(
        [...sources.frequencies].filter(([id]) => ids.has(id)).map(([, frequency]) => frequency),
        today
    );
    const presencesById = new Map(perSubject.map((subject) => [subject.id, subject.presences]));

    const leastLoved = perSubject
        .filter((subject) => subject.absences > 0)
        .toSorted((a, b) => b.absenceRate - a.absenceRate || b.absences - a.absences)
        .slice(0, 3);
    const mostLoved =
        perSubject
            .filter((subject) => subject.presences > 0)
            .toSorted((a, b) => a.absenceRate - b.absenceRate || b.presences - a.presences)
            .at(0) ?? null;

    const professors = rankPeople(
        classrooms.flatMap((classroom) =>
            classroom.professors.map((professor) => ({
                key: professor.siape ?? professor.name,
                name: titleCase(professor.name),
                photo: professor.photo,
                classroom
            }))
        ),
        presencesById
    ).slice(0, 3);

    const classmates = classmatesSummary(sources.members, byId, user.registration, presencesById);
    const posts = postsSummary(sources.posts, byId);
    const grades = gradesSummary(classrooms);
    const persona = pickPersona({
        attendance,
        units: subjects.units.length,
        classmates: classmates?.total ?? 0,
        hours: subjects.hours,
        maxHours: user.period_max_workload
    });

    return {
        year,
        firstName: titleCase(user.name.split(/\s+/)[0] ?? user.name),
        photo: user.photo,
        course: user.course ? titleCase(user.course.name) : null,
        subjects,
        attendance,
        leastLoved,
        mostLoved,
        professors,
        classmates,
        posts,
        grades,
        persona
    };
}

function subjectsSummary(classrooms: readonly Classroom[]): Wrapped['subjects'] {
    const units = countBy(classrooms, ({ subject }) =>
        subject.unit ? (subject.unit.code ?? unitLabel(subject.unit)) : null
    );
    return {
        count: new Set(classrooms.map(({ subject }) => subject.code)).size,
        hours: classrooms.reduce((total, { subject }) => total + (subject.hours ?? 0), 0),
        semesters: [...new Set(classrooms.map(({ semester }) => semester))].toSorted(),
        units: [...units]
            .map(([name, count]) => ({ name, count }))
            .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    };
}

const pastLessons = (frequency: ClassroomFrequency, today: string) =>
    frequency.lessons.filter((lesson) => lesson.occurred_on <= today);

function subjectAttendance(
    classroom: Classroom,
    frequency: ClassroomFrequency,
    today: string
): WrappedSubject {
    const lessons = pastLessons(frequency, today);
    const presences = lessons.filter((lesson) => lesson.status === 'presente').length;
    const absences = lessons.filter((lesson) => lesson.status === 'falta').length;
    return {
        id: classroom.id,
        code: classroom.subject.code,
        name: subjectName(classroom),
        presences,
        absences,
        absenceRate: presences + absences ? absences / (presences + absences) : 0
    };
}

function attendanceSummary(
    frequencies: readonly ClassroomFrequency[],
    today: string
): Wrapped['attendance'] {
    const lessons = frequencies.flatMap((frequency) => pastLessons(frequency, today));
    const attended = lessons.filter((lesson) => lesson.status === 'presente');
    const missed = lessons.filter((lesson) => lesson.status === 'falta');
    if (attended.length + missed.length === 0) return null;

    const weekdays = SCHOOL_DAYS.map((weekday) => ({
        weekday,
        presences: attended.filter((lesson) => weekdayOf(lesson.occurred_on) === weekday).length,
        absences: missed.filter((lesson) => weekdayOf(lesson.occurred_on) === weekday).length
    }));
    const toughest = weekdays
        .filter((day) => day.absences > 0)
        .toSorted(
            (a, b) =>
                b.absences - a.absences ||
                b.absences / (b.absences + b.presences) - a.absences / (a.absences + a.presences)
        )
        .at(0);

    const hours = attended.reduce(
        (total, { start_time, end_time }) =>
            start_time && end_time ? total + (minutes(end_time) - minutes(start_time)) / 60 : total,
        0
    );

    return {
        lessons: attended.length + missed.length,
        presences: attended.length,
        absences: missed.length,
        cancelled: lessons.filter((lesson) => lesson.status === 'cancelada').length,
        hours: Math.round(hours),
        percentage: Math.round((100 * attended.length) / (attended.length + missed.length)),
        morning: attended.filter(({ start_time }) => start_time && start_time < '08:30').length,
        night: attended.filter(({ start_time }) => start_time && start_time >= '18:00').length,
        longestStreak: longestStreak([...attended, ...missed]),
        weekdays,
        toughestWeekday: toughest?.weekday ?? null
    };
}

function longestStreak(lessons: readonly ClassroomFrequency['lessons'][number][]) {
    const ordered = lessons.toSorted((a, b) =>
        `${a.occurred_on}${a.start_time ?? ''}`.localeCompare(
            `${b.occurred_on}${b.start_time ?? ''}`
        )
    );
    let best = 0;
    let current = 0;
    for (const lesson of ordered) {
        current = lesson.status === 'presente' ? current + 1 : 0;
        best = Math.max(best, current);
    }
    return best;
}

function rankPeople(
    entries: readonly { key: string; name: string; photo: string | null; classroom: Classroom }[],
    presencesById: ReadonlyMap<string, number>
): WrappedPerson[] {
    const people = new Map<string, WrappedPerson>();
    for (const { key, name, photo, classroom } of entries) {
        const person = people.get(key) ?? {
            key,
            name,
            photo: null,
            classrooms: 0,
            lessons: 0,
            subjects: []
        };
        person.photo ??= photo ?? null;
        person.classrooms += 1;
        person.lessons += presencesById.get(classroom.id) ?? 0;
        const subject = subjectName(classroom);
        if (!person.subjects.includes(subject)) person.subjects.push(subject);
        people.set(key, person);
    }
    return [...people.values()].toSorted(
        (a, b) =>
            b.classrooms - a.classrooms || b.lessons - a.lessons || a.name.localeCompare(b.name)
    );
}

function classmatesSummary(
    members: ReadonlyMap<string, ClassroomMembers>,
    byId: ReadonlyMap<string, Classroom>,
    registration: string,
    presencesById: ReadonlyMap<string, number>
): Wrapped['classmates'] {
    const entries = [...members].flatMap(([id, { students }]) => {
        const classroom = byId.get(id);
        if (!classroom) return [];
        return students
            .filter((student) => student.registration !== registration)
            .map((student) => ({
                key: student.registration,
                name: titleCase(student.name),
                photo: student.photo ?? null,
                classroom
            }));
    });
    if (entries.length === 0) return null;
    const ranked = rankPeople(entries, presencesById);
    return { total: ranked.length, top: ranked.slice(0, 5) };
}

function postsSummary(
    posts: ReadonlyMap<string, readonly ClassroomPost[]>,
    byId: ReadonlyMap<string, Classroom>
): Wrapped['posts'] {
    const items = [...posts].filter(([id]) => byId.has(id));
    const all = items.flatMap(([, list]) => list);
    if (all.length === 0) return null;
    const count = (type: ClassroomPost['type']) => all.filter((post) => post.type === type).length;
    const chattiest = items
        .map(([id, list]) => ({
            name: subjectName(byId.get(id)!),
            count: list.filter((post) => post.type === 'news').length
        }))
        .filter((item) => item.count > 0)
        .toSorted((a, b) => b.count - a.count)
        .at(0);
    return {
        materials: count('material'),
        news: count('news'),
        assessments: count('assessment'),
        chattiest: chattiest ?? null
    };
}

function gradesSummary(classrooms: readonly Classroom[]): Wrapped['grades'] {
    const graded = classrooms.filter((classroom) => classroom.grade);
    if (graded.length === 0) return null;
    const counts = GRADES.map((grade) => ({
        grade,
        count: graded.filter((classroom) => classroom.grade === grade).length
    })).filter((item) => item.count > 0);
    const top = counts[0].grade;
    return {
        counts,
        total: graded.length,
        best: graded.filter((classroom) => classroom.grade === top).map(subjectName)
    };
}

const PERSONAS: Record<PersonaKey, { title: string; description: string }> = {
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
    explorador: {
        title: 'Passaporte Carimbado',
        description: 'Departamento novo? Você já passou por lá.'
    },
    social: {
        title: 'Ímã de Gente',
        description: 'Toda turma tem um rosto conhecido, e geralmente é o seu.'
    },
    estrategista: {
        title: 'Mestre do Cálculo de Faltas',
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

function pickPersona({
    attendance,
    units,
    classmates,
    hours,
    maxHours
}: {
    attendance: Wrapped['attendance'];
    units: number;
    classmates: number;
    hours: number;
    maxHours: number | null;
}): Wrapped['persona'] {
    const presences = attendance?.presences ?? 0;
    // carga máxima por período, somada nos dois semestres do ano
    const marathon = !!maxHours && hours >= 0.8 * maxHours * 2;
    const rules: [PersonaKey, boolean][] = [
        ['inabalavel', !!attendance && attendance.lessons >= 20 && attendance.percentage >= 95],
        ['matinal', presences >= 10 && (attendance?.morning ?? 0) / presences >= 0.3],
        ['noturna', presences >= 10 && (attendance?.night ?? 0) / presences >= 0.3],
        ['estrategista', !!attendance && attendance.percentage < 85],
        ['explorador', units >= 4],
        ['maratona', marathon],
        ['social', classmates >= 120]
    ];
    const key = rules.find(([, matches]) => matches)?.[0] ?? 'constante';
    return { key, ...PERSONAS[key] };
}

// O SIGAA divide uma sessão por conta: poucas consultas de turma por vez.
function limiter(size: number) {
    let active = 0;
    const waiting: (() => void)[] = [];
    return async <T>(task: () => Promise<T>) => {
        if (active >= size) await new Promise<void>((resolve) => waiting.push(resolve));
        active += 1;
        try {
            return await task();
        } finally {
            active -= 1;
            waiting.shift()?.();
        }
    };
}

const queue = limiter(3);

function queued<TData, TKey extends QueryKey>(options: {
    queryKey: TKey;
    queryFn: QueryFunction<TData, TKey>;
}) {
    return {
        queryKey: options.queryKey,
        queryFn: (context: QueryFunctionContext<TKey>) =>
            queue(async () => options.queryFn(context))
    };
}

export const wrappedYear = (today = nowInBrasilia().date) => Number(today.slice(0, 4));

// Fora do componente: com a mesma referência, o `combine` só roda quando os resultados mudam.
function combineSemesters(results: UseQueryResult<Classroom[]>[]) {
    const classrooms = results.flatMap((result) => result.data ?? []);
    const pending = results.some((result) => result.isPending);
    return {
        pending,
        failed: results.every((result) => result.isError),
        classrooms,
        enrolled: pending ? [] : classrooms.filter(isEnrolled)
    };
}

function combineDetails(results: UseQueryResult[]) {
    return {
        settled: results.filter((result) => !result.isPending).length,
        data: results.map((result) => result.data)
    };
}

export type WrappedState =
    | { status: 'loading'; progress: number }
    | { status: 'error' }
    | { status: 'success'; wrapped: Wrapped };

/** Busca as turmas do ano e os detalhes de cada uma, com o progresso do carregamento. */
export function useWrapped(user: UserProfile, today = nowInBrasilia().date): WrappedState {
    const year = wrappedYear(today);
    const semesters = useQueries({
        queries: ['1', '2'].map((half) =>
            queued(semesterClassroomsQueryOptions(`${year}.${half}`))
        ),
        combine: combineSemesters
    });

    const { enrolled } = semesters;
    const details = useQueries({
        queries: enrolled.flatMap((classroom) => [
            queued(classroomFrequencyQueryOptions(classroom.id)),
            queued(classroomMembersQueryOptions(classroom.id)),
            queued(classroomPostsQueryOptions(classroom.id))
        ]),
        combine: combineDetails
    });

    return useMemo((): WrappedState => {
        if (semesters.failed) return { status: 'error' };
        const total = enrolled.length * 3;
        if (semesters.pending || details.settled < total) {
            const loaded = semesters.pending ? 0 : 1 + details.settled;
            return { status: 'loading', progress: loaded / (total + 1) };
        }
        const pick = <T>(offset: number) =>
            new Map(
                enrolled.flatMap((classroom, index) => {
                    const data = details.data[index * 3 + offset];
                    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- posição fixa por tipo
                    return data ? [[classroom.id, data as T] as const] : [];
                })
            );
        return {
            status: 'success',
            wrapped: buildWrapped({
                year,
                today,
                user,
                classrooms: semesters.classrooms,
                frequencies: pick<ClassroomFrequency>(0),
                members: pick<ClassroomMembers>(1),
                posts: pick<ClassroomPost[]>(2)
            })
        };
    }, [semesters, enrolled, details, user, year, today]);
}
