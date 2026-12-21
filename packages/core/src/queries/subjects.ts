import type { PlannedClass } from '../lib/planned-schedule.ts';
import type { Classroom } from './classrooms.ts';
import type { components, operations } from './schema.gen.ts';

import { scheduleConflictFinder } from '../lib/planned-schedule.ts';
import { coursePeriod } from '../lib/profile.ts';
import { labelHomonyms } from '../lib/subject-display.ts';
import { api } from './api.ts';

export type CatalogSubject = components['schemas']['CatalogSubject'];
export type SubjectPage = components['schemas']['SubjectPage'];
export type SubjectClassroom = components['schemas']['SubjectClassroom'];
export type Requirements = components['schemas']['CatalogRequirements'];
export type SubjectKind = components['schemas']['SubjectKind'];
export const SUBJECT_KINDS = ['mandatory', 'optional', 'free'] as const satisfies SubjectKind[];
type RequirementFields = Pick<
    CatalogSubject,
    | 'prerequisites'
    | 'corequisites'
    | 'equivalences'
    | 'specific_equivalences'
    | 'offered_prerequisites'
    | 'offered_corequisites'
    | 'offered_equivalences'
> & { code?: string; name?: string | null };

export const subjectKindLabels: Record<SubjectKind, string> = {
    mandatory: 'Obrigatória',
    optional: 'Optativa',
    free: 'Eletivo'
};
export type SubjectsQuery = NonNullable<
    operations['search_subjects_public_subjects_get']['parameters']['query']
>;

function groupKey(group: Requirements[number]) {
    return [...new Set(group.map(({ code }) => code.trim().toUpperCase()))].toSorted().join('|');
}

export function effectiveEquivalences({
    equivalences,
    specific_equivalences
}: Pick<CatalogSubject, 'equivalences' | 'specific_equivalences'>) {
    const groups = [...(equivalences ?? []), ...(specific_equivalences ?? [])];
    return [...new Map(groups.map((group) => [groupKey(group), group])).values()];
}

/** Sem grupo completo com oferta recente, preserva os pré-requisitos do SIGAA. */
export function displayedRequirements(subject: RequirementFields) {
    const recent = subject.offered_prerequisites;
    const equivalences = subject.offered_equivalences ?? subject.equivalences;
    const shown = new Set((equivalences ?? []).map(groupKey));
    const specific = subject.specific_equivalences?.filter(
        (group) => group.length > 0 && !shown.has(groupKey(group))
    );
    const [general, specificShown] = labelHomonyms(
        [equivalences, specific?.length ? specific : null],
        {
            code: subject.code,
            name: subject.name ?? undefined
        }
    );
    return {
        prerequisites: recent?.length ? recent : subject.prerequisites,
        corequisites: subject.offered_corequisites ?? subject.corequisites,
        equivalences: general,
        specificEquivalences: specificShown
    };
}

export const SEARCH_MIN_LENGTH = 3;
export const SEARCH_MAX_LENGTH = 32;

/** Texto válido da busca; fora dos limites mantém o anterior. */
export function searchText(q: string, previous: string | null = null): string | null {
    const text = q.trim();
    if (!text) return null;
    return text.length < SEARCH_MIN_LENGTH || text.length > SEARCH_MAX_LENGTH ? previous : text;
}

/** As recomendadas dependem do histórico do momento e não vão para o disco. */
export const subjectsQueryOptions = (query: SubjectsQuery) =>
    api.queryOptions(
        'get',
        '/public/subjects',
        { params: { query } },
        query.recommended ? { staleTime: 0, gcTime: 60_000, meta: { persist: false } } : undefined
    );

export function takenCodes(history: Classroom[], approved: Set<string>): Set<string> {
    const taken = new Set(approved);
    for (const c of history) if (c.status === 'cursando') taken.add(c.subject.code);
    return taken;
}

/** Feita pela própria matéria ou por um grupo inteiro de equivalências (grupo vazio não vale). */
export function covered(
    codes: Set<string> | null | undefined,
    subject: Pick<CatalogSubject, 'code' | 'equivalences' | 'specific_equivalences'>
): boolean {
    if (!codes) return false;
    return (
        codes.has(subject.code) ||
        effectiveEquivalences(subject).some(
            (group) => group.length > 0 && group.every((r) => codes.has(r.code))
        )
    );
}

export const subjectRequirementLabel = ({ code, subject }: Requirements[number][number]) =>
    subject?.name ?? code;

export type Occupancy = 'free' | 'filling' | 'full';

export interface Seats {
    vacancies: number;
    occupied: number;
    available: number;
    occupancy: Occupancy;
}

/** Cheia a partir de 100% e enchendo acima de 75%; `null` sem os números do SIGAA. */
export function seats({ vacancies, occupied }: SubjectClassroom): Seats | null {
    if (vacancies == null || occupied == null) return null;
    const ratio = vacancies > 0 ? occupied / vacancies : 1;
    return {
        vacancies,
        occupied,
        available: Math.max(0, vacancies - occupied),
        occupancy: ratio >= 1 ? 'full' : ratio > 0.75 ? 'filling' : 'free'
    };
}

export function withoutScheduleConflicts(
    subjects: CatalogSubject[],
    planned?: readonly PlannedClass[]
) {
    if (!planned?.length) return subjects;
    const conflict = scheduleConflictFinder(planned);
    return subjects.flatMap((subject) => {
        const classrooms = subject.classrooms.filter(
            (classroom) => !conflict(subject.code, classroom)
        );
        return classrooms.length ? [{ ...subject, classrooms }] : [];
    });
}

export function currentCurriculumPeriod(
    entry: string | null | undefined,
    semester: string | undefined
): number | null {
    return coursePeriod(entry ?? null, semester);
}
