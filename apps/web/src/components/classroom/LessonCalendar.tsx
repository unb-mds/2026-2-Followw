import type { Lesson } from '@followw/core/queries/classrooms.ts';
import type { DayProps } from 'react-day-picker';

import {
    isLessonMarkable,
    lessonsByDay,
    type MarkLessons
} from '@followw/core/lib/classroom-details.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { createContext, use, useMemo } from 'react';
import { ptBR } from 'react-day-picker/locale';

import { LessonCalendarCarousel } from '#/components/classroom/LessonCalendarCarousel';
import { Calendar } from '#/components/ui/calendar';
import { Card } from '#/components/ui/card';
import { cn } from '#/lib/shadcn';

type Status = Lesson['status'];

const MARKER_STYLE: Partial<Record<Status, string>> = {
    presente: 'bg-primary',
    falta: 'bg-destructive',
    nao_registrada: 'bg-muted-foreground/40'
};

const STATUS_NAME: Record<Status, string> = {
    presente: 'presença',
    falta: 'falta',
    nao_registrada: 'não registrada',
    cancelada: 'aula cancelada'
};

interface CalendarState {
    days: Map<string, Lesson[]>;
    onMark: MarkLessons;
    pending: boolean;
}

const CalendarContext = createContext<CalendarState>({
    days: new Map(),
    onMark: () => {},
    pending: false
});

const LEGEND = { presente: 'Presença', falta: 'Falta', nao_registrada: 'Não registrada' };

const dayLabel = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC'
});

const HiddenMonthCaption = () => <span hidden />;

const formatDayLabel = (isoDate: string) => dayLabel.format(new Date(`${isoDate}T12:00:00Z`));

const toDate = (iso: string) => {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year, month - 1, day);
};

const isoOf = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function LessonDay({ day, modifiers, children, className, ...props }: DayProps) {
    const { days, onMark, pending } = use(CalendarContext);
    const lessons = days.get(day.isoDate) ?? [];
    const editable = lessons.filter(isLessonMarkable);
    const nextMark = editable.every((lesson) => lesson.marked && lesson.status === 'presente')
        ? 'falta'
        : editable.every((lesson) => lesson.marked && lesson.status === 'falta')
          ? null
          : 'presente';
    const nextLabel = nextMark ? STATUS_NAME[nextMark] : STATUS_NAME.nao_registrada;
    const cancelled = lessons.length > 0 && lessons.every((l) => l.status === 'cancelada');
    const dayTone = lessons.some((lesson) => lesson.status === 'falta')
        ? 'bg-destructive/5'
        : lessons.some((lesson) => lesson.status === 'nao_registrada')
          ? 'bg-muted'
          : lessons.some((lesson) => lesson.status === 'presente')
            ? 'bg-primary/5'
            : undefined;
    if (modifiers.hidden)
        return (
            <td {...props} className={cn(className, 'bg-transparent p-0')}>
                <div className="aspect-square w-full" />
            </td>
        );
    const cellClass = cn(
        'relative flex aspect-square w-full flex-col items-center justify-center rounded-lg text-sm tabular-nums',
        dayTone,
        modifiers.today && ['font-semibold', !dayTone && 'bg-muted'],
        lessons.length === 0 && 'text-muted-foreground',
        cancelled && 'line-through'
    );
    const content = (
        <>
            {children}
            <span aria-hidden="true" className="absolute top-1 right-1 flex gap-0.5">
                {lessons.map(
                    (lesson) =>
                        MARKER_STYLE[lesson.status] && (
                            <span
                                key={lesson.id}
                                className={cn('size-2 rounded-full', MARKER_STYLE[lesson.status])}
                            />
                        )
                )}
            </span>
        </>
    );
    return (
        <td {...props} className={cn(className, 'p-0')}>
            {editable.length > 0 ? (
                <button
                    type="button"
                    aria-label={`Marcar aulas de ${formatDayLabel(day.isoDate)}`}
                    title={`Próxima marcação: ${nextLabel}.`}
                    disabled={pending}
                    onClick={() => onMark(editable, nextMark)}
                    className={cn(
                        cellClass,
                        'cursor-pointer transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50'
                    )}
                >
                    {content}
                </button>
            ) : (
                <div className={cellClass}>{content}</div>
            )}
        </td>
    );
}

export function LessonCalendar({
    lessons,
    onMark,
    pending
}: {
    lessons: Lesson[];
    onMark: MarkLessons;
    pending: boolean;
}) {
    const days = useMemo(() => lessonsByDay(lessons), [lessons]);
    const state = useMemo(() => ({ days, onMark, pending }), [days, onMark, pending]);
    const dates = [...days.keys()].toSorted();
    const today = toDate(nowInBrasilia().date);
    const start = dates[0] ? toDate(dates[0]) : today;
    const last = dates.at(-1);
    const end = last ? toDate(last) : today;
    // abre no mês atual, se houver aulas nele, ou no mais próximo
    const month = today < start ? start : today > end ? end : today;

    return (
        <CalendarContext value={state}>
            <Card size="sm" className="items-center px-3">
                <LessonCalendarCarousel initialMonth={month} startMonth={start} endMonth={end}>
                    {(visibleMonth, fixedWeeks) => (
                        <Calendar
                            locale={ptBR}
                            today={today}
                            month={visibleMonth}
                            hideNavigation
                            fixedWeeks={fixedWeeks}
                            showOutsideDays={false}
                            className="w-full bg-transparent p-0 [--cell-size:--spacing(9)]"
                            classNames={{
                                root: 'w-full',
                                month_grid: 'w-full border-collapse',
                                weekdays: 'flex gap-1 border-b border-border pb-3',
                                week: 'mt-1 flex w-full gap-1',
                                day: 'min-w-0 flex-1 text-center',
                                hidden: 'pointer-events-none'
                            }}
                            components={{ Day: LessonDay, MonthCaption: HiddenMonthCaption }}
                            labels={{
                                labelGridcell: (date) => {
                                    const iso = isoOf(date);
                                    const statuses = (days.get(iso) ?? []).map(
                                        (l) => STATUS_NAME[l.status]
                                    );
                                    const label = formatDayLabel(iso);
                                    return statuses.length
                                        ? `${label}: ${statuses.join(', ')}`
                                        : label;
                                }
                            }}
                        />
                    )}
                </LessonCalendarCarousel>
                <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {(['presente', 'falta', 'nao_registrada'] as const).map((status) => (
                        <li key={status} className="flex items-center gap-1.5">
                            <span
                                aria-hidden="true"
                                className={cn('size-2 rounded-full', MARKER_STYLE[status])}
                            />
                            {LEGEND[status]}
                        </li>
                    ))}
                </ul>
            </Card>
        </CalendarContext>
    );
}
