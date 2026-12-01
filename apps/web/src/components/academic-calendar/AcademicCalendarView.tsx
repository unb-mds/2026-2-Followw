import type { SemesterDate } from '@followw/core/lib/semester-dates.ts';
import type { ComponentProps, ReactNode } from 'react';

import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { ptBR } from 'react-day-picker/locale';

import { SectionHeader } from '#/components/SectionHeader';
import { Button, buttonVariants } from '#/components/ui/button';
import { Calendar, CalendarDayButton } from '#/components/ui/calendar';
import { Card, CardContent } from '#/components/ui/card';
import { cn } from '#/lib/shadcn';

const toDate = (iso: string) => {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year, month - 1, day);
};
const isoOf = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const longDate = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
});
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const navButtonClass = buttonVariants({
    variant: 'ghost',
    className: 'size-11 p-0 aria-disabled:opacity-50'
});

function AcademicDayButton({
    children,
    className,
    modifiers,
    ...props
}: ComponentProps<typeof CalendarDayButton>) {
    return (
        <CalendarDayButton
            {...props}
            locale={ptBR}
            modifiers={modifiers}
            className={cn(
                className,
                'border-2 group-data-[focused=true]/day:ring-0 group-data-[focused=true]/day:focus-visible:ring-2 data-[selected-single=true]:bg-transparent data-[selected-single=true]:text-foreground',
                modifiers.selected
                    ? 'border-ring/50 group-data-[focused=true]/day:border-ring/50'
                    : 'border-transparent group-data-[focused=true]/day:border-transparent'
            )}
        >
            {children}
            {modifiers.event && (
                <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 size-1.5 rounded-full bg-primary"
                />
            )}
        </CalendarDayButton>
    );
}

export function AcademicCalendarView({
    today,
    startDate,
    dates,
    children
}: {
    today: string;
    startDate: string;
    dates: SemesterDate[];
    children?: ReactNode;
}) {
    const [selected, setSelected] = useState<Date>();
    const todayDate = toDate(today);
    const selectedIso = selected ? isoOf(selected) : undefined;
    const visibleDates = selectedIso
        ? dates.filter(({ date }) => date === selectedIso)
        : dates.filter(({ date }) => date >= today).slice(0, 8);
    const byDay = useMemo(() => {
        const days = new Map<string, SemesterDate[]>();
        for (const date of dates) {
            const entries = days.get(date.date) ?? [];
            entries.push(date);
            days.set(date.date, entries);
        }
        return days;
    }, [dates]);
    const lastDate = dates.at(-1)?.date ?? today;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <Card aria-label="Calendário do semestre">
                <CardContent className="px-3 sm:px-4">
                    <Calendar
                        mode="single"
                        locale={ptBR}
                        today={todayDate}
                        defaultMonth={todayDate}
                        startMonth={toDate(startDate > today ? today : startDate)}
                        endMonth={toDate(lastDate < today ? today : lastDate)}
                        selected={selected}
                        onSelect={setSelected}
                        showOutsideDays={false}
                        className="mx-auto w-full max-w-lg bg-transparent p-0 [--cell-size:--spacing(9)] sm:[--cell-size:--spacing(11)]"
                        classNames={{
                            root: 'w-full',
                            button_previous: navButtonClass,
                            button_next: navButtonClass,
                            month_caption: 'flex h-11 w-full items-center justify-center px-11',
                            month_grid: 'w-full border-collapse',
                            day: 'group/day relative min-w-0 flex-1 rounded-lg text-center',
                            day_button: 'min-w-0',
                            weekdays: 'flex gap-1 border-b border-border pb-3',
                            week: 'mt-1 flex w-full gap-1',
                            today: 'rounded-lg bg-muted font-semibold',
                            hidden: 'pointer-events-none invisible'
                        }}
                        modifiers={{ event: [...byDay.keys()].map(toDate) }}
                        modifiersClassNames={{ event: 'bg-primary/5' }}
                        components={{ DayButton: AcademicDayButton }}
                        labels={{
                            labelDayButton: (date) => {
                                const items = byDay.get(isoOf(date));
                                const label = longDate.format(date);
                                return items
                                    ? `${label}: ${items.map(({ title }) => title).join('; ')}`
                                    : label;
                            }
                        }}
                    />
                </CardContent>
            </Card>
            <section aria-label="Datas importantes" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <SectionHeader title="Datas importantes" className="mb-0" />
                    {selected && (
                        <Button variant="link" size="sm" onClick={() => setSelected(undefined)}>
                            Ver todas as datas
                        </Button>
                    )}
                </div>
                <Card>
                    <CardContent>
                        {visibleDates.length > 0 ? (
                            <ul className="divide-y divide-border">
                                {visibleDates.map(({ id, date, title, classroom }) => (
                                    <li
                                        key={id}
                                        className="flex items-center gap-4 py-4 first:pt-0 last:pb-0"
                                    >
                                        <time
                                            dateTime={date}
                                            className="flex min-h-16 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/5 px-2 py-2 tabular-nums"
                                        >
                                            <span className="text-xl font-semibold text-foreground">
                                                {date.slice(8)}
                                            </span>
                                            <span className="text-xs text-muted-foreground uppercase">
                                                {shortMonth.format(toDate(date)).replace('.', '')}
                                            </span>
                                        </time>
                                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                                            {classroom ? (
                                                <>
                                                    <Link
                                                        to="/turmas/$id"
                                                        params={{ id: classroom.id }}
                                                        search={{ tab: 'posts' }}
                                                        className="min-h-6 text-base font-medium wrap-anywhere text-foreground underline-offset-4 hover:text-primary hover:underline"
                                                    >
                                                        {title}
                                                    </Link>
                                                    <p className="text-xs wrap-anywhere text-muted-foreground">
                                                        {classroom.subject.code} ·{' '}
                                                        {classroom.subject.name}
                                                    </p>
                                                </>
                                            ) : (
                                                <p className="text-base font-medium wrap-anywhere">
                                                    {title}
                                                </p>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                {selected
                                    ? 'Nenhum evento previsto para este dia.'
                                    : 'Nenhuma próxima data prevista para este semestre.'}
                            </p>
                        )}
                        {children && <div className="mt-4 flex flex-col gap-3">{children}</div>}
                    </CardContent>
                </Card>
            </section>
        </div>
    );
}
