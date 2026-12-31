import type { InternshipItem } from '@followw/core/queries/internships.ts';

import { titleCase } from '@followw/core/lib/profile.ts';
import {
    formatInternshipDate,
    formatInternshipMoney,
    vacanciesLabel
} from '@followw/core/queries/internships.ts';
import { Briefcase, Calendar, Users } from 'lucide-react';
import { useId } from 'react';

export function InternshipCard({
    internship,
    onClick
}: {
    internship: InternshipItem;
    onClick: () => void;
}) {
    const stipendFormatted = formatInternshipMoney(internship.stipend);
    const id = useId();

    return (
        // oxlint-disable-next-line followw/no-raw-ui-element -- card inteiro clicável
        <button
            type="button"
            onClick={onClick}
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-details`}
            className="flex w-full cursor-pointer flex-col gap-3 rounded-2xl bg-card p-4 text-left text-card-foreground shadow-card ring-1 ring-foreground/8 transition-colors hover:bg-primary/5 hover:ring-primary/40 focus-visible:focus-ring"
        >
            <span className="flex items-center gap-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Briefcase className="size-5" aria-hidden="true" />
                </span>
                <span id={`${id}-title`} className="text-sm leading-snug font-semibold">
                    {titleCase(internship.title)}
                </span>
            </span>

            <span
                id={`${id}-details`}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
            >
                <span className="font-medium text-foreground">
                    {stipendFormatted ? (
                        <span className="text-primary">{stipendFormatted}</span>
                    ) : (
                        <span>Bolsa a combinar</span>
                    )}
                </span>
                <span className="flex items-center gap-1">
                    <Users className="size-3.5" aria-hidden="true" />
                    <span>{vacanciesLabel(internship.vacancies)}</span>
                </span>
                <span className="flex items-center gap-1">
                    <Calendar className="size-3.5" aria-hidden="true" />
                    <span>Inscrições até {formatInternshipDate(internship.published_until)}</span>
                </span>
            </span>
        </button>
    );
}
