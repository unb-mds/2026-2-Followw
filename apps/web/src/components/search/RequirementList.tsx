import type { DisplayRequirements } from '@followw/core/lib/subject-display.ts';

import { subjectLabel } from '@followw/core/lib/subject-display.ts';
import { subjectRequirementLabel } from '@followw/core/queries/subjects.ts';

import { SubjectDisclosure } from '#/components/search/SubjectDisclosure';
import { SubjectSearchLink } from '#/components/search/SubjectSearchLink';

export function RequirementList({
    requirements,
    start
}: {
    requirements: DisplayRequirements;
    /** Quantas alternativas vêm antes; com ele, a lista aparece aberta e sempre numerada. */
    start?: number;
}) {
    if (!requirements.length) return null;
    const alternatives = start !== undefined || requirements.length > 1;
    const groups = requirements.map((group, index) => (
        <div key={group.map(({ code }) => code).join('|')} className="flex min-w-0 flex-col gap-1">
            {alternatives && (
                <p className="text-xs text-muted-foreground">
                    {`Alternativa ${(start ?? 0) + index + 1}`}
                    {group.length > 1 ? ' · Todas as disciplinas deste grupo' : ''}
                </p>
            )}
            <ul className="flex min-w-0 flex-col gap-1">
                {group.map((requirement) => (
                    <li key={requirement.code} className="min-w-0 wrap-anywhere">
                        <SubjectSearchLink query={requirement.code}>
                            {subjectLabel(subjectRequirementLabel(requirement), requirement)}
                        </SubjectSearchLink>
                    </li>
                ))}
            </ul>
        </div>
    ));
    if (start !== undefined)
        return (
            <div className="mt-1 flex min-w-0 flex-col gap-2 border-l pl-3 font-normal">
                {groups}
            </div>
        );
    return (
        <SubjectDisclosure count={new Set(requirements.flat().map(({ code }) => code)).size}>
            {(alternatives || requirements[0].length > 1) && (
                <p className="text-xs text-muted-foreground">
                    {alternatives
                        ? 'Uma alternativa completa é suficiente.'
                        : 'Todas as disciplinas abaixo são necessárias.'}
                </p>
            )}
            {groups}
        </SubjectDisclosure>
    );
}
