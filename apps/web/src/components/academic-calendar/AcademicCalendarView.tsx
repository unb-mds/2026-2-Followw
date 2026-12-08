import type { SemesterDate } from '@followw/core/lib/semester-dates.ts';
import type { ComponentProps, ReactNode } from 'react';

import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { ptBR } from 'react-day-picker/locale';

import { holidayName, MonthCalendar } from '#/components/MonthCalendar';
import { SectionHeader } from '#/components/SectionHeader';
import { Button } from '#/components/ui/button';
import { CalendarDayButton, CalendarDayContent } from '#/components/ui/calendar';
import { Card, CardContent } from '#/components/ui/card';
import { calendarDateKey, parseCalendarDate } from '#/lib/calendar-date';
import { cn } from '#/lib/shadcn';

const longDate = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
});
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const EVENT_MARKERS = [
    { id: 'event', className: 'bg-primary', label: 'Datas oficiais' },
    { id: 'assessment', className: 'bg-warning', label: 'Avaliações das turmas' },
    { id: 'task', className: 'bg-muted-foreground', label: 'Tarefas' }
];
const isTask = (entry: SemesterDate) => entry.kind === 'task';
const isAssessment = (entry: SemesterDate) =>
    entry.kind === 'assessment' || (!entry.kind && Boolean(entry.classroom));
const isOfficial = (entry: SemesterDate) => !isAssessment(entry) && !isTask(entry);

function AcademicDayButton({
    children,
    modifiers,
    ...props
}: ComponentProps<typeof CalendarDayButton>) {
    return (
        <CalendarDayButton {...props} locale={ptBR} modifiers={modifiers}>
            <CalendarDayContent markers={EVENT_MARKERS.filter(({ id }) => modifiers[id])}>
                {children}
            </CalendarDayContent>
        </CalendarDayButton>
    );
}

export function AcademicCalendarView({
    today,
    startDate,
    dates,
    onMonthChange,
    children
}: {
    today: string;
    startDate: string;
    dates: SemesterDate[];
    onMonthChange?: (month: string) => void;
    children?: ReactNode;
}) {
    const [selected, setSelected] = useState<Date>();
    const todayDate = parseCalendarDate(today);
    const byDay = useMemo(() => {
        const dateIndex = new Map<string, SemesterDate[]>();
        for (const entry of dates) {
            const day = dateIndex.get(entry.date);
            if (day) day.push(entry);
            else dateIndex.set(entry.date, [entry]);
        }
        return dateIndex;
    }, [dates]);
    const entriesOn = (date: Date) => byDay.get(calendarDateKey(date)) ?? [];
    const hasAssessments = dates.some(isAssessment);
    const hasTasks = dates.some(isTask);
    const visibleDates = selected
        ? (byDay.get(calendarDateKey(selected)) ?? [])
        : dates.filter(({ date }) => date >= today).slice(0, 8);
    const lastDate = dates.at(-1)?.date ?? today;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <section aria-label="Calendário" className="flex flex-col gap-2">
                <MonthCalendar
                    className="max-w-lg"
                    mode="single"
                    today={todayDate}
                    initialMonth={todayDate}
                    startMonth={parseCalendarDate(startDate > today ? today : startDate)}
                    endMonth={parseCalendarDate(lastDate)}
                    onMonthChange={(month) => {
                        setSelected(undefined);
                        onMonthChange?.(calendarDateKey(month).slice(0, 7));
                    }}
                    selected={selected}
                    onSelect={setSelected}
                    showOutsideDays={false}
                    modifiers={{
                        event: (date: Date) =>
                            entriesOn(date).some(
                                (entry) => isOfficial(entry) && entry.title !== holidayName(date)
                            ),
                        assessment: (date: Date) => entriesOn(date).some(isAssessment),
                        task: (date: Date) => entriesOn(date).some(isTask)
                    }}
                    components={{ DayButton: AcademicDayButton }}
                    labels={{
                        labelDayButton: (date) => {
                            const items = entriesOn(date);
                            const holiday = holidayName(date);
                            const titles = items.map(({ title }) => title);
                            if (holiday && !titles.includes(holiday)) titles.unshift(holiday);
                            const label = longDate.format(date);
                            return titles.length ? `${label}: ${titles.join('; ')}` : label;
                        }
                    }}
                />
                {(hasAssessments || hasTasks) && (
                    <ul
                        aria-label="Legenda do calendário"
                        className="flex flex-wrap justify-center gap-4 text-xs text-muted-foreground"
                    >
                        {EVENT_MARKERS.filter(
                            ({ id }) =>
                                id === 'event' || (id === 'assessment' ? hasAssessments : hasTasks)
                        ).map(({ id, className, label }) => (
                            <li key={id} className="flex items-center gap-1.5">
                                <span
                                    aria-hidden="true"
                                    className={cn('size-1.5 rounded-full', className)}
                                />
                                {label}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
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
                                {visibleDates.map(({ id, date, title, classroom, kind }) => (
                                    <li
                                        key={id}
                                        className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                                    >
                                        <time
                                            dateTime={date}
                                            className="flex min-h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/5 p-1 tabular-nums"
                                        >
                                            <span className="text-base leading-tight font-semibold text-foreground">
                                                {date.slice(8)}
                                            </span>
                                            <span className="text-xs text-muted-foreground uppercase">
                                                {shortMonth
                                                    .format(parseCalendarDate(date))
                                                    .replace('.', '')}
                                            </span>
                                        </time>
                                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            {classroom ? (
                                                <>
                                                    <Link
                                                        to="/turmas/$id"
                                                        params={{ id: classroom.id }}
                                                        search={{ tab: 'posts' }}
                                                        className="text-sm font-medium wrap-anywhere text-foreground underline-offset-4 hover:text-primary hover:underline"
                                                    >
                                                        {title}
                                                    </Link>
                                                    <p className="text-xs wrap-anywhere text-muted-foreground">
                                                        {kind === 'task' ? 'Tarefa · ' : ''}
                                                        {classroom.subject.code} ·{' '}
                                                        {classroom.subject.name}
                                                    </p>
                                                </>
                                            ) : (
                                                <p className="text-sm font-medium wrap-anywhere">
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
