import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { vacanciesLabel } from '@followw/core/queries/internships.ts';
import { seats } from '@followw/core/queries/subjects.ts';

import { OCCUPANCY_COLOR } from '#/components/search/occupancy';
import { cn } from '#/lib/shadcn';

export function Seats({ classroom }: { classroom: SubjectClassroom }) {
    const status = seats(classroom);
    if (!status) return null;
    const { available, occupancy } = status;
    return (
        <span
            className={cn('shrink-0 text-xs font-medium tabular-nums', OCCUPANCY_COLOR[occupancy])}
        >
            {available === 0 ? 'Cheia' : vacanciesLabel(available)}
        </span>
    );
}
