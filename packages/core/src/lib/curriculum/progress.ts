import type { CompletedSubjects } from '../../queries/completed-subjects.ts';
import type { CourseCurriculum, CurriculumSubject } from '../../queries/curriculum.ts';

import { creditedCodes } from '../../queries/completed-subjects.ts';
import { effectiveEquivalences, type Requirements } from '../../queries/subjects.ts';

export function estimatedProgress(matrix: CourseCurriculum, completed: CompletedSubjects) {
    const {
        total_workload: total,
        required_workload: required,
        optional_min_workload: optional,
        complementary_min_workload: complementary,
        elective_max_workload: electiveLimit
    } = matrix;
    if (
        !total ||
        required == null ||
        optional == null ||
        complementary == null ||
        electiveLimit == null
    )
        return null;

    const available = creditedCodes(completed);

    const listed = new Set<string>();
    function credit(subjects: CurriculumSubject[], mandatory = false) {
        let credited = 0;
        const unmatched: { code: string; hours?: number | null; groups: Requirements }[] = [];
        for (const subject of subjects) {
            const { code } = subject;
            if (listed.has(code)) continue;
            listed.add(code);
            if (available.delete(code)) {
                credited += mandatory
                    ? (subject.hours ?? completed[code].hours ?? 0)
                    : Math.max(subject.hours ?? 0, completed[code].hours ?? 0);
            } else
                unmatched.push({
                    code,
                    hours: subject.hours,
                    groups: effectiveEquivalences(subject)
                });
        }
        const split = new Set<string>();
        if (mandatory) {
            const pending = new Set(unmatched.map((subject) => subject.code));
            for (const [source, targets] of Object.entries(matrix.equivalence_splits ?? {})) {
                if (targets.every((code) => pending.has(code)) && available.delete(source)) {
                    for (const target of targets) {
                        pending.delete(target);
                        split.add(target);
                    }
                }
            }
        }
        unmatched.sort((a, b) => a.groups.length - b.groups.length);
        for (const subject of unmatched) {
            if (split.has(subject.code)) {
                credited += subject.hours ?? 0;
                continue;
            }
            const group = subject.groups.find(
                (codes) => codes.length > 0 && codes.every(({ code }) => available.has(code))
            );
            if (!group || !subject.hours) continue;
            for (const { code } of group) available.delete(code);
            credited += subject.hours;
        }
        return credited;
    }

    const mandatoryHours = credit(
        matrix.periods.filter((p) => p.period > 0).flatMap((p) => p.subjects),
        true
    );
    const optionalHours = credit(
        matrix.periods.filter((p) => p.period === 0).flatMap((p) => p.subjects)
    );
    const complementaryHours = credit(matrix.complementary);
    let electiveHours = 0;
    for (const code of available) electiveHours += completed[code].hours ?? 0;

    const credited = Math.min(
        total,
        Math.min(required, mandatoryHours) +
            Math.min(optional, optionalHours + Math.min(electiveLimit, electiveHours)) +
            Math.min(complementary, complementaryHours)
    );
    return { completed: credited, total, percentage: (credited / total) * 100 };
}
