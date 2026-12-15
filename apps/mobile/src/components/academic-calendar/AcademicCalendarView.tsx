import type { SemesterDate } from '@followw/core/lib/semester-dates.ts';
import type { ReactNode } from 'react';

import { daysFrom } from '@followw/core/lib/classroom-details.ts';
import { useRouter } from 'expo-router';
import { Fragment, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { CalendarDayContent, holidayName, MonthCalendar } from '@/components/MonthCalendar';
import { SectionHeader } from '@/components/SectionHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { longDayLabel, MONTHS_SHORT, shortDayLabel } from '@/lib/month';
import { cn } from '@/lib/utils';

const SHADED_PERIOD_MAX_DAYS = 7;

const EVENT_MARKERS = [
    { id: 'event', className: 'bg-primary', label: 'Datas oficiais' },
    { id: 'assessment', className: 'bg-info', label: 'Avaliações' },
    { id: 'task', className: 'bg-muted-foreground', label: 'Tarefas' }
] as const;

const isTask = (entry: SemesterDate) => entry.kind === 'task';
const isAssessment = (entry: SemesterDate) =>
    entry.kind === 'assessment' || (!entry.kind && Boolean(entry.classroom));
const isOfficial = (entry: SemesterDate) => !isAssessment(entry) && !isTask(entry);

function shiftIsoDay(iso: string, delta: number) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10);
}

function weekdayOf(iso: string) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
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
    const router = useRouter();
    const [selected, setSelected] = useState<string>();
    const selectedDay = selected?.startsWith(month) ? selected : undefined;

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
            dates.flatMap(({ date, until }) =>
                until && daysFrom(date, until) + 1 <= SHADED_PERIOD_MAX_DAYS
                    ? [{ start: date, end: until }]
                    : []
            ),
        [dates]
    );

    const inPeriod = (date: string) =>
        periods.some(({ start, end }) => start <= date && date <= end);
    const startsRun = (date: string) =>
        inPeriod(date) && (weekdayOf(date) === 0 || !inPeriod(shiftIsoDay(date, -1)));
    const endsRun = (date: string) =>
        inPeriod(date) && (weekdayOf(date) === 6 || !inPeriod(shiftIsoDay(date, 1)));

    const entriesOn = (date: string) => byDay.get(date) ?? [];
    const hasAssessments = dates.some(isAssessment);
    const hasTasks = dates.some(isTask);
    const summaryStart = selectedDay ?? `${month}-01`;
    const summaryEnd = selectedDay ?? `${month}-31`;
    const summaryDates = dates.flatMap(({ id, summary }) =>
        summary && summary.start <= summaryEnd && summary.end >= summaryStart
            ? [{ id, ...summary }]
            : []
    );
    const individualDates = selectedDay
        ? (byDay.get(selectedDay) ?? [])
        : dates.filter(({ date, calendarOnly }) => date.startsWith(month) && !calendarOnly);

    return (
        <View className="min-w-0 gap-4">
            <View accessibilityLabel="Calendário" className="gap-2">
                <MonthCalendar
                    className="max-w-lg"
                    today={today}
                    month={month}
                    startMonth={startMonth}
                    endMonth={endMonth}
                    showOutsideDays
                    onMonthChange={(nextMonth) => {
                        setSelected(undefined);
                        onMonthChange(nextMonth);
                    }}
                    renderDay={({ date, outside, today: isToday, holiday }) => {
                        const items = entriesOn(date);
                        const active = selectedDay === date;
                        const period = inPeriod(date);
                        const periodStart = startsRun(date);
                        const periodEnd = endsRun(date);
                        const periodJoin = period && !periodEnd;
                        const markers = EVENT_MARKERS.filter(({ id }) => {
                            if (id === 'event')
                                return items.some(
                                    (entry) =>
                                        isOfficial(entry) && entry.title !== holidayName(date)
                                );
                            if (id === 'assessment') return items.some(isAssessment);
                            return items.some(isTask);
                        });

                        const titles = items.map(({ title }) => title);
                        if (holiday && !titles.includes(holiday)) titles.unshift(holiday);
                        const baseLabel = longDayLabel(date);
                        const label = titles.length
                            ? `${baseLabel}: ${titles.join('; ')}`
                            : baseLabel;

                        return (
                            <>
                                {periodJoin && (
                                    <View
                                        pointerEvents="none"
                                        className="absolute inset-y-0 -right-1 w-1 bg-primary/10"
                                    />
                                )}
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={label}
                                    accessibilityState={{ disabled: outside, selected: active }}
                                    disabled={outside}
                                    onPress={() =>
                                        setSelected((current) =>
                                            current === date ? undefined : date
                                        )
                                    }
                                    className={cn(
                                        'aspect-square w-full items-center justify-center',
                                        period
                                            ? cn(
                                                  'rounded-none bg-primary/10',
                                                  periodStart && 'rounded-l-md',
                                                  periodEnd && 'rounded-r-md'
                                              )
                                            : 'rounded-md active:bg-muted',
                                        active &&
                                            cn('border-2 border-ring/50', !period && 'bg-muted'),
                                        outside && 'opacity-50'
                                    )}
                                >
                                    <CalendarDayContent
                                        day={Number(date.slice(8))}
                                        markers={markers}
                                        textClassName={cn(
                                            outside && 'text-muted-foreground',
                                            isToday && 'font-semibold text-foreground',
                                            holiday && 'text-destructive'
                                        )}
                                    />
                                </Pressable>
                            </>
                        );
                    }}
                />
                {(hasAssessments || hasTasks) && (
                    <View
                        accessibilityLabel="Legenda do calendário"
                        className="my-2 flex-row flex-wrap justify-center gap-4"
                    >
                        {EVENT_MARKERS.filter(
                            ({ id }) =>
                                id === 'event' || (id === 'assessment' ? hasAssessments : hasTasks)
                        ).map(({ id, className, label }) => (
                            <View key={id} className="flex-row items-center gap-1.5">
                                <View
                                    accessibilityElementsHidden
                                    className={cn('size-1.5 rounded-full', className)}
                                />
                                <Text className="text-xs text-muted-foreground">{label}</Text>
                            </View>
                        ))}
                    </View>
                )}
            </View>
            <View accessibilityLabel="Datas importantes" className="gap-3">
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <SectionHeader title="Datas importantes" className="mb-0" />
                    {selectedDay && (
                        <Button variant="link" size="sm" onPress={() => setSelected(undefined)}>
                            <Text>Ver todas as datas</Text>
                        </Button>
                    )}
                </View>
                {summaryDates.length > 0 && (
                    <Card>
                        <CardContent>
                            <View accessibilityLabel="Períodos e prazos">
                                {summaryDates.map(({ id, title, start, end, kind }, index) => (
                                    <Fragment key={id}>
                                        {index > 0 && <View className="h-px bg-border" />}
                                        <View
                                            className={cn(
                                                'gap-0.5 py-3',
                                                index === 0 && 'pt-0',
                                                index === summaryDates.length - 1 && 'pb-0'
                                            )}
                                        >
                                            <Text className="text-sm font-medium">{title}</Text>
                                            <Text className="text-xs text-muted-foreground">
                                                {kind === 'period' && `${shortDayLabel(start)} – `}
                                                {kind === 'deadline' && 'Até '}
                                                {shortDayLabel(end)}
                                            </Text>
                                        </View>
                                    </Fragment>
                                ))}
                            </View>
                        </CardContent>
                    </Card>
                )}
                <Card>
                    <CardContent>
                        {individualDates.length > 0 ? (
                            <View>
                                {individualDates.map(
                                    ({ id, date, title, classroom, kind }, index) => {
                                        const monthNumber = Number(date.slice(5, 7));
                                        return (
                                            <Fragment key={id}>
                                                {index > 0 && <View className="h-px bg-border" />}
                                                <View
                                                    className={cn(
                                                        'flex-row items-center gap-3 py-3',
                                                        index === 0 && 'pt-0',
                                                        index === individualDates.length - 1 &&
                                                            'pb-0'
                                                    )}
                                                >
                                                    <View className="min-h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/5 p-1">
                                                        <Text className="text-base leading-tight font-semibold text-foreground tabular-nums">
                                                            {date.slice(8)}
                                                        </Text>
                                                        <Text className="text-xs text-muted-foreground uppercase">
                                                            {MONTHS_SHORT[monthNumber - 1]}
                                                        </Text>
                                                    </View>
                                                    <View className="min-w-0 flex-1 gap-0.5">
                                                        {classroom ? (
                                                            <>
                                                                <Pressable
                                                                    accessibilityRole="link"
                                                                    onPress={() =>
                                                                        router.push({
                                                                            pathname:
                                                                                '/turmas/[id]',
                                                                            params: {
                                                                                id: classroom.id,
                                                                                tab: 'posts'
                                                                            }
                                                                        })
                                                                    }
                                                                    className="active:opacity-70"
                                                                >
                                                                    <Text className="text-sm font-medium text-foreground">
                                                                        {title}
                                                                    </Text>
                                                                </Pressable>
                                                                <Text className="text-xs text-muted-foreground">
                                                                    {kind === 'task'
                                                                        ? 'Tarefa · '
                                                                        : ''}
                                                                    {classroom.subject.name}
                                                                </Text>
                                                            </>
                                                        ) : (
                                                            <Text className="text-sm font-medium">
                                                                {title}
                                                            </Text>
                                                        )}
                                                    </View>
                                                </View>
                                            </Fragment>
                                        );
                                    }
                                )}
                            </View>
                        ) : (
                            <Text className="text-sm text-muted-foreground">
                                {selectedDay
                                    ? 'Nenhum evento previsto para este dia.'
                                    : 'Nenhum evento previsto para este mês.'}
                            </Text>
                        )}
                        {children && <View className="mt-4 gap-3">{children}</View>}
                    </CardContent>
                </Card>
            </View>
        </View>
    );
}
