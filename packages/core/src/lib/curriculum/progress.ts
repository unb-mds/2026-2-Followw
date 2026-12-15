import type { Classroom } from '../../queries/classrooms.ts';
import type { CompletedSubjects } from '../../queries/completed-subjects.ts';
import type { CourseCurriculum, CurriculumSubject } from '../../queries/curriculum.ts';

import { creditedCodes } from '../../queries/completed-subjects.ts';

function takeEquivalence(subject: CurriculumSubject, available: Set<string>) {
    if (!subject.hours) return null;
    const group = subject.equivalences?.find(
        (codes) => codes.length > 0 && codes.every(({ code }) => available.has(code))
    );
    if (!group) return null;
    for (const { code } of group) available.delete(code);
    return { group, hours: subject.hours };
}

function curriculumCredits(matrix: CourseCurriculum, completed: CompletedSubjects) {
    const available = creditedCodes(completed);
    const fulfilled = new Set(available);
    const listed = new Set<string>();
    function credit(subjects: CurriculumSubject[]) {
        let credited = 0;
        const unmatched: CurriculumSubject[] = [];
        for (const subject of subjects) {
            const { code } = subject;
            if (listed.has(code)) continue;
            listed.add(code);
            if (available.delete(code)) credited += subject.hours ?? completed[code].hours ?? 0;
            else unmatched.push(subject);
        }
        const pending: CurriculumSubject[] = [];
        for (const subject of unmatched) {
            const match = takeEquivalence(subject, available);
            if (match) {
                fulfilled.add(subject.code);
                credited += match.hours;
            } else if (subject.equivalences?.length) pending.push(subject);
        }
        return { credited, pending };
    }

    const mandatory = credit(matrix.periods.filter((p) => p.period > 0).flatMap((p) => p.subjects));
    const optional = credit(
        matrix.periods.filter((p) => p.period === 0).flatMap((p) => p.subjects)
    );
    const complementary = credit(matrix.complementary);
    let freeHours = 0;
    let freeHoursKnown = true;
    for (const code of available) {
        const { hours } = completed[code];
        if (hours == null || !Number.isFinite(hours) || hours < 0) freeHoursKnown = false;
        else freeHours += hours;
    }
    return { mandatory, optional, complementary, available, fulfilled, freeHours, freeHoursKnown };
}

export function optionalCredit(optional: number, free: number, limit: number, pending: number) {
    const direct = Math.min(optional, pending);
    return direct + Math.max(0, Math.min(free, limit, pending - direct));
}

export type CurrentSubject = Classroom['subject'] & { hours: number };

export function projectFreeSubjects(
    matrix: CourseCurriculum,
    completed: CompletedSubjects,
    current: ReadonlyMap<string, CurrentSubject>
) {
    const limit = matrix.elective_max_workload;
    if (limit == null || !Number.isFinite(limit) || limit < 0) return null;
    const credits = curriculumCredits(matrix, completed);
    if (!credits.freeHoursKnown) return null;

    const { available, fulfilled } = credits;
    for (const [code, subject] of current)
        if (subject.kind === 'free' && !fulfilled.has(code)) available.add(code);

    function equivalentHours(pending: CurriculumSubject[]) {
        let hours = 0;
        for (const subject of pending) {
            if (current.has(subject.code)) continue;
            const match = takeEquivalence(subject, available);
            if (!match) continue;
            // A parte já concluída continua no saldo livre informado pelo histórico.
            let used = 0;
            let added = 0;
            for (const { code } of match.group) {
                if (completed[code]) used += completed[code].hours ?? 0;
                else added += current.get(code)!.hours;
            }
            hours += used ? Math.min(added, Math.max(0, match.hours - used)) : match.hours;
        }
        return hours;
    }

    const mandatory = equivalentHours(credits.mandatory.pending);
    const optional = equivalentHours(credits.optional.pending);
    const complementary = equivalentHours(credits.complementary.pending);
    let free = 0;
    for (const [code, subject] of current)
        if (available.has(code) && !fulfilled.has(code)) free += subject.hours;
    return {
        fulfilled,
        mandatory,
        optional,
        complementary,
        free,
        limit: limit - credits.freeHours
    };
}

export function estimatedProgress(matrix: CourseCurriculum, completed: CompletedSubjects) {
    const {
        total_workload: total,
        required_workload: required,
        optional_min_workload: optional,
        complementary_min_workload: complementary,
        elective_max_workload: freeLimit
    } = matrix;
    if (
        !total ||
        required == null ||
        optional == null ||
        complementary == null ||
        freeLimit == null
    )
        return null;

    const credits = curriculumCredits(matrix, completed);

    // Quando os mínimos não somam a carga total, optativas extras preenchem o saldo.
    const optionalCap = Math.max(optional, total - required - complementary);
    const credited = Math.min(
        total,
        Math.min(required, credits.mandatory.credited) +
            optionalCredit(credits.optional.credited, credits.freeHours, freeLimit, optionalCap) +
            Math.min(complementary, credits.complementary.credited)
    );
    return { completed: credited, total, percentage: (credited / total) * 100 };
}
