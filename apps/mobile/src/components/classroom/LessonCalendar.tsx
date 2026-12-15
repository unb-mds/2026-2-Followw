import type { Lesson } from '@followw/core/queries/classrooms.ts';
import type { TriggerRef } from '@rn-primitives/dropdown-menu';

import {
    isLessonMarkable,
    lessonsByDay,
    type MarkLessons
} from '@followw/core/lib/classroom-details.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';

import { LessonMenuContent } from '@/components/classroom/LessonMenu';
import { CalendarDayContent, MonthCalendar } from '@/components/MonthCalendar';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Text } from '@/components/ui/text';
import { dayLabel, monthOf } from '@/lib/month';
import { cn } from '@/lib/utils';

type Status = Lesson['status'];

const DOT_COLOR: Partial<Record<Status, string>> = {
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

const LEGEND = { presente: 'Presença', falta: 'Falta', nao_registrada: 'Não registrada' };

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
    const dates = [...days.keys()].toSorted();
    const today = nowInBrasilia().date;
    const start = monthOf(dates[0] ?? today);
    const end = monthOf(dates.at(-1) ?? today);
    const current = monthOf(today);
    const initialMonth = current < start ? start : current > end ? end : current;

    return (
        <Card size="sm" className="items-center px-3">
            <MonthCalendar
                className="max-w-sm"
                initialMonth={initialMonth}
                startMonth={start}
                endMonth={end}
                today={today}
                renderDay={({ date, today: isToday, holiday }) => (
                    <LessonDay
                        day={date}
                        today={isToday}
                        holiday={holiday}
                        lessons={days.get(date) ?? []}
                        onMark={onMark}
                        pending={pending}
                    />
                )}
            />
            <View className="flex-row flex-wrap justify-center gap-x-4 gap-y-1">
                {(['presente', 'falta', 'nao_registrada'] as const).map((status) => (
                    <View key={status} className="flex-row items-center gap-1.5">
                        <View className={cn('size-2 rounded-full', DOT_COLOR[status])} />
                        <Text className="text-xs text-muted-foreground">{LEGEND[status]}</Text>
                    </View>
                ))}
            </View>
        </Card>
    );
}

function LessonDay({
    day,
    today,
    holiday,
    lessons,
    onMark,
    pending
}: {
    day: string;
    today: boolean;
    holiday?: string;
    lessons: Lesson[];
    onMark: MarkLessons;
    pending: boolean;
}) {
    const anchor = useRef<TriggerRef>(null);
    const editable = lessons.filter(isLessonMarkable);
    const cancelled =
        lessons.length > 0 && lessons.every((lesson) => lesson.status === 'cancelada');
    const statuses = lessons.map((lesson) => STATUS_NAME[lesson.status]);
    const name = holiday ? `${dayLabel(day)}, ${holiday}` : dayLabel(day);
    const label = statuses.length ? `${name}: ${statuses.join(', ')}` : name;
    const markers = lessons.flatMap((lesson) =>
        DOT_COLOR[lesson.status] ? [{ id: lesson.id, className: DOT_COLOR[lesson.status]! }] : []
    );
    const cellClass = 'aspect-square w-full items-center justify-center rounded-md';
    const content = (
        <CalendarDayContent
            day={Number(day.slice(8))}
            markers={markers}
            textClassName={cn(
                today && 'font-semibold text-foreground',
                holiday ? 'text-destructive' : lessons.length === 0 && 'text-muted-foreground',
                cancelled && 'line-through'
            )}
        />
    );
    if (editable.length === 0)
        return (
            <View accessible accessibilityLabel={label} className={cellClass}>
                {content}
            </View>
        );
    // o menu ancora num View medido, como o da lista; o toque fica no Pressable
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild ref={anchor}>
                <View>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Marcar aulas de ${dayLabel(day)}`}
                        accessibilityHint={label}
                        disabled={pending}
                        onPress={() => anchor.current?.open()}
                        className={cn(cellClass, 'active:bg-muted', pending && 'opacity-50')}
                    >
                        {content}
                    </Pressable>
                </View>
            </DropdownMenuTrigger>
            <LessonMenuContent lessons={editable} onMark={onMark} />
        </DropdownMenu>
    );
}
