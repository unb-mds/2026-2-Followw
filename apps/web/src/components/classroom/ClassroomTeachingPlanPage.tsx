import type { Classroom, TeachingPlan } from '@followw/core/queries/classrooms.ts';

import { ClassroomTeachingPlan } from '#/components/classroom/ClassroomTeachingPlan';
import { StandalonePage } from '#/components/StandalonePage';

export function ClassroomTeachingPlanPage({
    classroom,
    plan
}: {
    classroom: Classroom;
    plan: TeachingPlan;
}) {
    return (
        <StandalonePage
            to="/turmas/$id"
            params={{ id: classroom.id }}
            title="Plano de ensino"
            ariaLabel="Voltar à turma"
            className="gap-12"
        >
            <div className="flex flex-col gap-3">
                <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
                    {classroom.subject.name}
                </h2>
                <p className="text-sm text-muted-foreground">
                    <span className="font-semibold text-primary">{classroom.subject.code}</span>
                    {` · Turma ${classroom.number} · ${classroom.semester}`}
                </p>
            </div>
            <ClassroomTeachingPlan plan={plan} />
        </StandalonePage>
    );
}
