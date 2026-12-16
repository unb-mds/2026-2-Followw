import type { Classroom } from '../../queries/classrooms.ts';
import type { CompletedSubjects } from '../../queries/completed-subjects.ts';
import type { CourseCurriculum } from '../../queries/curriculum.ts';
import type { AcademicState, CurriculumModel, FlowEdge, FlowSubject } from './types.ts';

import { completedCodes, creditedCodes } from '../../queries/completed-subjects.ts';
import { covered, takenCodes } from '../../queries/subjects.ts';
import { curriculumEdges, unlockedSubjects } from './relations.ts';

export const stateLabels: Record<AcademicState, string> = {
    completed: 'Concluída',
    dispensed: 'Dispensada',
    enrolled: 'Em curso',
    overdue: 'Atrasada',
    pending: 'Pendente',
    unknown: 'Histórico indisponível'
};

/** Só os períodos regulares, sem repetir matérias e sem as que não têm nome no catálogo. */
export function normalizeCurriculum(curriculum: CourseCurriculum): CurriculumModel {
    const blocks = curriculum.periods
        .filter((block) => block.period > 0)
        .toSorted((a, b) => a.period - b.period);
    const byCode = new Map<string, FlowSubject>();
    for (const { period, subjects } of blocks) {
        for (const subject of subjects) {
            const name = subject.name;
            if (name?.trim() && !byCode.has(subject.code))
                byCode.set(subject.code, { ...subject, name, period });
        }
    }
    const subjects = [...byCode.values()];
    const edges = curriculumEdges(subjects, byCode);
    // alternativa no mesmo semestre ou depois faria a linha voltar; segue só no modal
    const backwards = ({ kind, alternative, source, target }: FlowEdge) =>
        kind === 'prerequisite' &&
        alternative &&
        byCode.get(source)!.period >= byCode.get(target)!.period;
    return {
        periods: [...new Set(blocks.map((block) => block.period))],
        subjects,
        byCode,
        edges: edges.filter((edge) => !backwards(edge)),
        unlocks: unlockedSubjects(edges, byCode)
    };
}

export function academicState(
    history: Classroom[] | undefined,
    currentPeriod: number | null,
    completed: CompletedSubjects | undefined
): (subject: FlowSubject) => AcademicState {
    if (!completed) return () => 'unknown';
    const credited = creditedCodes(completed);
    const resolved = completedCodes(completed);
    const taken = history && takenCodes(history, resolved);
    return (subject) => {
        if (covered(credited, subject)) return 'completed';
        if (covered(resolved, subject)) return 'dispensed';
        if (!history) return 'unknown';
        if (covered(taken, subject)) return 'enrolled';
        if (currentPeriod !== null && subject.period <= currentPeriod) return 'overdue';
        return 'pending';
    };
}

export function initialMobilePeriod(periods: number[], ownCourse: boolean, current: number | null) {
    if (!periods.length) return null;
    if (!ownCourse || current === null) return periods[0];
    return periods.reduce((closest, period) =>
        Math.abs(period - current) < Math.abs(closest - current) ? period : closest
    );
}
