import { getActiveSemester } from '@followw/core/calendar.ts';
import { semesterCountdown } from '@followw/core/lib/semester-dates.ts';
import { Link } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';

import { InstitutionalEvaluationSection } from '#/components/home/InstitutionalEvaluationSection';
import { SemesterProgress } from '#/components/home/SemesterProgress';
import { SectionHeader } from '#/components/SectionHeader';
import { buttonVariants } from '#/components/ui/button';
import { cn } from '#/lib/shadcn';

export function SemesterSection({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const semester = getActiveSemester(today);
    const countdown = semesterCountdown(today);
    const countdownLabel =
        countdown?.kind === 'upcoming'
            ? countdown.semester.semester.endsWith('.4')
                ? 'até o início das aulas de verão'
                : 'até o início das aulas'
            : countdown?.remaining === 0
              ? 'Último dia de aulas'
              : 'até o fim das aulas';

    return (
        <section aria-label="Semestre">
            <div className="mb-3 flex items-center justify-between gap-2">
                <SectionHeader title="Semestre" className="mb-0" />
                {semester && (
                    <span className="px-2.5 text-sm font-medium text-primary">
                        {semester.semester}
                    </span>
                )}
            </div>
            {loggedIn && <InstitutionalEvaluationSection today={today} />}
            <div className="grid grid-cols-3 gap-3">
                {countdown && (
                    <SemesterProgress
                        remaining={countdown.remaining}
                        percent={countdown.kind === 'in_classes' ? countdown.percent : undefined}
                        countdownLabel={countdownLabel}
                    />
                )}
                <Link
                    to="/calendario"
                    className={buttonVariants({
                        variant: 'ghost',
                        className: cn(
                            'group/calendar relative flex h-auto min-h-24 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl bg-card px-2 py-3 text-foreground shadow-card ring-1 ring-foreground/8 hover:bg-card dark:hover:bg-card',
                            !countdown && 'col-span-full'
                        )
                    })}
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-primary/5 opacity-0 transition-opacity group-hover/calendar:opacity-100"
                    />
                    <CalendarDays
                        className="relative size-6 text-muted-foreground"
                        aria-hidden="true"
                    />
                    <span className="relative text-center text-sm leading-tight font-normal whitespace-normal text-foreground">
                        Calendário
                    </span>
                </Link>
            </div>
        </section>
    );
}
