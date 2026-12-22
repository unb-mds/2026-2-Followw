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
    /** `start` numera as outras alternativas a partir das que já aparecem. */
    children: (groups: DisplayRequirements, start?: number) => React.ReactNode;
}) {
    const [expanded, setExpanded] = useState(false);
    const { recent, others } = prerequisiteGroups(preferred, all);
    if (!others.length) return children(recent);
    return (
        <>
            {children(recent)}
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
            {expanded && children(others, recent.length)}
        </>
    );
}
