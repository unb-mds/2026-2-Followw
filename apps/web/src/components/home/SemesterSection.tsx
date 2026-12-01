import { getActiveSemester } from '@followw/core/calendar.ts';
import { semesterProgress } from '@followw/core/lib/semester-dates.ts';
import { Link } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';

import { InstitutionalEvaluationSection } from '#/components/home/InstitutionalEvaluationSection';
import { SemesterProgress } from '#/components/home/SemesterProgress';
import { SectionHeader } from '#/components/SectionHeader';
import { buttonVariants } from '#/components/ui/button';
import { Card } from '#/components/ui/card';

export function SemesterSection({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const semester = getActiveSemester(today);
    if (!semester) return null;

    const { remaining, percent } = semesterProgress(semester, today);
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
                <Card size="sm" className="relative col-span-2 min-h-32 justify-center gap-1 p-6">
                    <SemesterProgress value={percent} />
                    <span
                        aria-hidden="true"
                        className="absolute top-4 right-4 text-xs leading-none font-medium text-primary tabular-nums"
                    >
                        {percent}%
                    </span>
                    <h3 className="text-3xl font-medium text-foreground tabular-nums sm:text-4xl">
                        <span className="font-semibold">{remaining}</span>{' '}
                        {remaining === 1 ? 'Dia' : 'Dias'}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        {today > semester.classes.end
                            ? 'Período de aulas encerrado'
                            : remaining === 0
                              ? 'Último dia de aulas'
                              : 'até o fim das aulas'}
                    </p>
                </Card>
                <Link
                    to="/calendario-academico"
                    aria-label="Calendário acadêmico"
                    className={buttonVariants({
                        variant: 'ghost',
                        className:
                            'group/calendar relative flex h-auto min-h-28 flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl bg-card px-2 py-4 text-foreground shadow-card ring-1 ring-foreground/8 hover:bg-card dark:hover:bg-card'
                    })}
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-primary/5 opacity-0 transition-opacity group-hover/calendar:opacity-100"
                    />
                    <span className="relative flex h-10 items-center">
                        <CalendarDays className="size-8 text-muted-foreground" aria-hidden="true" />
                    </span>
                    <span className="relative text-center text-xs font-normal whitespace-normal text-foreground">
                        Calendário acadêmico
                    </span>
                </Link>
            </div>
        </section>
    );
}
