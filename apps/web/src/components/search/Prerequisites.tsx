import type { DisplayRequirements } from '@followw/core/lib/subject-display.ts';
import type { Requirements } from '@followw/core/queries/subjects.ts';

import { prerequisiteGroups } from '@followw/core/lib/subject-display.ts';
import { useState } from 'react';

import { Button } from '#/components/ui/button';

export function Prerequisites({
    preferred,
    all,
    children
}: {
    preferred: Requirements;
    all?: Requirements | null;
    children: (groups: DisplayRequirements, expanded: boolean) => React.ReactNode;
}) {
    const [expanded, setExpanded] = useState(false);
    const { requirements, hasOthers } = prerequisiteGroups(preferred, all, expanded);
    if (!hasOthers) return children(requirements, false);
    return (
        <>
            {children(requirements, expanded)}
            <Button
                type="button"
                variant="link"
                size="xs"
                className="mt-1 px-0"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
            >
                {expanded ? 'Ocultar outras alternativas' : 'Ver outras alternativas'}
            </Button>
        </>
    );
}
