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

const longDate = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
});
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const EVENT_MARKERS = [{ id: 'event', className: 'bg-primary' }];

function AcademicDayButton({
    children,
    modifiers,
    ...props
}: ComponentProps<typeof CalendarDayButton>) {
    return (
        <CalendarDayButton {...props} locale={ptBR} modifiers={modifiers}>
            <CalendarDayContent markers={modifiers.event ? EVENT_MARKERS : undefined}>
                {children}
            </CalendarDayContent>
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
    const todayDate = parseCalendarDate(today);
    const { byDay, eventDays } = useMemo(() => {
        const dateIndex = new Map<string, SemesterDate[]>();
        for (const entry of dates) {
            const day = dateIndex.get(entry.date);
            if (day) day.push(entry);
            else dateIndex.set(entry.date, [entry]);
        }
        // feriados já aparecem em vermelho, sem marcador
        const days = [...dateIndex]
            .map(([date, entries]) => ({ date: parseCalendarDate(date), entries }))
            .filter(({ date, entries }) => entries.some(({ title }) => title !== holidayName(date)))
            .map(({ date }) => date);
        return { byDay: dateIndex, eventDays: days };
    }, [dates]);
    const visibleDates = selected
        ? (byDay.get(calendarDateKey(selected)) ?? [])
        : dates.filter(({ date }) => date >= today).slice(0, 8);
    const lastDate = dates.at(-1)?.date ?? today;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <section aria-label="Calendário do semestre">
                <MonthCalendar
                    className="max-w-lg"
                    mode="single"
                    today={todayDate}
                    initialMonth={todayDate}
                    startMonth={parseCalendarDate(startDate > today ? today : startDate)}
                    endMonth={parseCalendarDate(lastDate < today ? today : lastDate)}
                    selected={selected}
                    onSelect={setSelected}
                    showOutsideDays={false}
                    modifiers={{ event: eventDays }}
                    components={{ DayButton: AcademicDayButton }}
                    labels={{
                        labelDayButton: (date) => {
                            const items = byDay.get(calendarDateKey(date)) ?? [];
                            const holiday = holidayName(date);
                            const titles = items.map(({ title }) => title);
                            if (holiday && !titles.includes(holiday)) titles.unshift(holiday);
                            const label = longDate.format(date);
                            return titles.length ? `${label}: ${titles.join('; ')}` : label;
                        }
                    }}
                />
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
                                {visibleDates.map(({ id, date, title, classroom }) => (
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
