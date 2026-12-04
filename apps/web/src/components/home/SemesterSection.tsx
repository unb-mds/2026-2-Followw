import { getActiveSemester } from '@followw/core/calendar.ts';
import { semesterProgress } from '@followw/core/lib/semester-dates.ts';
import { Link } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';

import { InstitutionalEvaluationSection } from '#/components/home/InstitutionalEvaluationSection';
import { SemesterProgress } from '#/components/home/SemesterProgress';
import { SectionHeader } from '#/components/SectionHeader';
import { buttonVariants } from '#/components/ui/button';

export function SemesterSection({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const semester = getActiveSemester(today);
    if (!semester) return null;

    const { remaining, percent } = semesterProgress(semester, today);
    const countdownLabel =
        today > semester.classes.end
            ? 'Período de aulas encerrado'
            : remaining === 0
              ? 'Último dia de aulas'
              : 'até o fim das aulas';

    return (
        <section aria-label="Semestre">
            <div className="mb-3 flex items-center justify-between gap-2">
                <SectionHeader title="Semestre" className="mb-0" />
                <span className="px-2.5 text-sm font-medium text-primary">{semester.semester}</span>
            </div>
            {loggedIn && (
                <InstitutionalEvaluationSection semester={semester.semester} today={today} />
            )}
            <div className="grid grid-cols-3 gap-3">
                <SemesterProgress
                    remaining={remaining}
                    percent={percent}
                    countdownLabel={countdownLabel}
                />
                <Link
                    to="/calendario-academico"
                    aria-label="Calendário acadêmico"
                    className={buttonVariants({
                        variant: 'ghost',
                        className:
                            'ui-semester-calendar group/calendar relative flex h-auto min-h-24 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl bg-card px-2 py-3 text-foreground shadow-card hover:bg-card dark:hover:bg-card'
                    })}
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-primary/5 opacity-0 transition-opacity group-hover/calendar:opacity-100"
                    />
                    <CalendarDays
                        className="ui-semester-calendar-icon relative size-6 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="relative text-center text-sm leading-tight font-normal whitespace-normal text-foreground">
                        Calendário acadêmico
                    </span>
                </Link>
            </div>
        </section>
    );
}
