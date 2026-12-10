import type { SemesterDate } from '@followw/core/lib/semester-dates.ts';
import type { ComponentProps, ReactNode } from 'react';

import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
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
const shortDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const PERIOD_START_SUFFIX = / \(início\)$/;
const DAY_MS = 86_400_000;
const SHADED_PERIOD_MAX_DAYS = 7;
const dayOffset = (date: Date, days: number) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const EVENT_MARKERS = [
    { id: 'event', className: 'bg-primary', label: 'Datas oficiais' },
    { id: 'assessment', className: 'bg-info', label: 'Avaliações' },
    { id: 'task', className: 'bg-muted-foreground', label: 'Tarefas' }
];
const isTask = (entry: SemesterDate) => entry.kind === 'task';
const isAssessment = (entry: SemesterDate) =>
    entry.kind === 'assessment' || (!entry.kind && Boolean(entry.classroom));
const isOfficial = (entry: SemesterDate) => !isAssessment(entry) && !isTask(entry);
const PERIOD_CLASSES = {
    period: 'rounded-none bg-primary/10 *:hover:bg-primary/10! *:data-[selected-single=true]:bg-transparent!',
    periodStart: 'rounded-l-(--cell-radius)',
    periodEnd: 'rounded-r-(--cell-radius)',
    periodJoin: 'after:absolute after:inset-y-0 after:left-full after:w-1 after:bg-primary/10'
};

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
    startMonth,
    endMonth,
    month,
    dates,
    onMonthChange,
    children
}: {
    today: string;
    startMonth: string;
    endMonth: string;
    month: string;
    dates: SemesterDate[];
    onMonthChange: (month: string) => void;
    children?: ReactNode;
}) {
    const [selected, setSelected] = useState<Date>();
    const dayKey = selected ? calendarDateKey(selected) : undefined;
    const selectedDay = dayKey?.startsWith(month) ? dayKey : undefined;
    const calendarSection = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!selectedDay) return undefined;
        function clearOnOutsideClick(event: MouseEvent) {
            const target = event.target;
            if (
                target instanceof Element &&
                calendarSection.current?.contains(target.closest('button[data-day]'))
            )
                return;
            setSelected(undefined);
        }
        function clearOnEscape(event: KeyboardEvent) {
            if (event.key === 'Escape' && !event.defaultPrevented) setSelected(undefined);
        }
        document.addEventListener('click', clearOnOutsideClick, true);
        document.addEventListener('keydown', clearOnEscape);
        return () => {
            document.removeEventListener('click', clearOnOutsideClick, true);
            document.removeEventListener('keydown', clearOnEscape);
        };
    }, [selectedDay]);
    const byDay = useMemo(() => {
        const dateIndex = new Map<string, SemesterDate[]>();
        for (const entry of dates) {
            const day = dateIndex.get(entry.date);
            if (day) day.push(entry);
            else dateIndex.set(entry.date, [entry]);
        }
        return dateIndex;
    }, [dates]);
    const periods = useMemo(
        () =>
            dates.flatMap(({ date, until }) => {
                if (!until) return [];
                const days =
                    Math.round(
                        (parseCalendarDate(until).getTime() - parseCalendarDate(date).getTime()) /
                            DAY_MS
                    ) + 1;
                return days < SHADED_PERIOD_MAX_DAYS ? [{ start: date, end: until }] : [];
            }),
        [dates]
    );
    const inPeriod = (date: Date) => {
        const key = calendarDateKey(date);
        return periods.some(({ start, end }) => start <= key && key <= end);
    };
    const startsRun = (date: Date) =>
        inPeriod(date) && (date.getDay() === 0 || !inPeriod(dayOffset(date, -1)));
    const endsRun = (date: Date) =>
        inPeriod(date) && (date.getDay() === 6 || !inPeriod(dayOffset(date, 1)));
    const entriesOn = (date: Date) => byDay.get(calendarDateKey(date)) ?? [];
    const hasAssessments = dates.some(isAssessment);
    const hasTasks = dates.some(isTask);
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-31`;
    const intervals = dates.filter(
        ({ date, until }) =>
            until &&
            (selectedDay
                ? date <= selectedDay && selectedDay <= until
                : date <= monthEnd && until >= monthStart)
    );
    const individualDates = (
        selectedDay
            ? (byDay.get(selectedDay) ?? [])
            : dates.filter(({ date }) => date.startsWith(month))
    ).filter(({ until }) => !until);

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <section ref={calendarSection} aria-label="Calendário" className="flex flex-col gap-2">
                <MonthCalendar
                    className="max-w-lg"
                    mode="single"
                    today={parseCalendarDate(today)}
                    month={parseCalendarDate(`${month}-01`)}
                    startMonth={parseCalendarDate(`${startMonth}-01`)}
                    endMonth={parseCalendarDate(`${endMonth}-01`)}
                    onMonthChange={(nextMonth) => {
                        setSelected(undefined);
                        onMonthChange(calendarDateKey(nextMonth).slice(0, 7));
                    }}
                    selected={selectedDay ? selected : undefined}
                    onSelect={setSelected}
                    showOutsideDays
                    disabled={(date: Date) => calendarDateKey(date).slice(0, 7) !== month}
                    modifiers={{
                        event: (date: Date) =>
                            entriesOn(date).some(
                                (entry) => isOfficial(entry) && entry.title !== holidayName(date)
                            ),
                        assessment: (date: Date) => entriesOn(date).some(isAssessment),
                        task: (date: Date) => entriesOn(date).some(isTask),
                        period: inPeriod,
                        periodStart: startsRun,
                        periodEnd: endsRun,
                        periodJoin: (date: Date) => inPeriod(date) && !endsRun(date)
                    }}
                    modifiersClassNames={PERIOD_CLASSES}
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
                        className="my-2 flex flex-wrap justify-center gap-4 text-xs text-muted-foreground"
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
                    {selectedDay && (
                        <Button variant="link" size="sm" onClick={() => setSelected(undefined)}>
                            Ver todas as datas
                        </Button>
                    )}
                </div>
                {intervals.length > 0 && (
                    <Card>
                        <CardContent>
                            <ul aria-label="Períodos" className="divide-y divide-border">
                                {intervals.map(({ id, date, until, title }) => (
                                    <li
                                        key={id}
                                        className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0"
                                    >
                                        <p className="text-sm font-medium wrap-anywhere">
                                            {title.replace(PERIOD_START_SUFFIX, '')}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {shortDay.format(parseCalendarDate(date))} –{' '}
                                            {shortDay.format(parseCalendarDate(until ?? date))}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                    </Card>
                )}
                <Card>
                    <CardContent>
                        {individualDates.length > 0 ? (
                            <ul className="divide-y divide-border">
                                {individualDates.map(({ id, date, title, classroom, kind }) => (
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
                                {selectedDay
                                    ? 'Nenhum evento previsto para este dia.'
                                    : 'Nenhum evento previsto para este mês.'}
                            </p>
                        )}
                        {children && <div className="mt-4 flex flex-col gap-3">{children}</div>}
                    </CardContent>
                </Card>
            </section>
        </div>
    );
}
