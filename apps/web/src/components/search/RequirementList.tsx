import type { DisplayRequirements } from '@followw/core/lib/subject-display.ts';

import { subjectLabel } from '@followw/core/lib/subject-display.ts';
import { subjectRequirementLabel } from '@followw/core/queries/subjects.ts';

import { SubjectDisclosure } from '#/components/search/SubjectDisclosure';
import { SubjectSearchLink } from '#/components/search/SubjectSearchLink';

export function RequirementList({
    requirements,
    expanded
}: {
    requirements: DisplayRequirements;
    expanded?: boolean;
}) {
    if (!requirements.length) return null;
    const alternatives = requirements.length > 1;
    const groups = (
        <>
            {(alternatives || requirements[0].length > 1) && (
                <p className="text-xs text-muted-foreground">
                    {alternatives
                        ? 'Uma alternativa completa é suficiente.'
                        : 'Todas as disciplinas abaixo são necessárias.'}
                </p>
            )}
            {requirements.map((group, index) => (
                <div
                    key={group.map(({ code }) => code).join('|')}
                    className="flex min-w-0 flex-col gap-1"
                >
                    {alternatives && (
                        <p className="text-xs text-muted-foreground">
                            {`Alternativa ${index + 1}`}
                            {group.length > 1 ? ' · Todas as disciplinas deste grupo' : ''}
                        </p>
                    )}
                    <ul className="flex min-w-0 flex-col gap-1">
                        {group.map((requirement) => (
                            <li key={requirement.code} className="min-w-0 wrap-anywhere">
                                <SubjectSearchLink query={requirement.code}>
                                    {subjectLabel(
                                        subjectRequirementLabel(requirement),
                                        requirement
                                    )}
                                </SubjectSearchLink>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </>
    );
    if (expanded) return <div className="flex min-w-0 flex-col gap-2 font-normal">{groups}</div>;
    return (
        <SubjectDisclosure count={new Set(requirements.flat().map(({ code }) => code)).size}>
            {groups}
        </SubjectDisclosure>
    );
}
