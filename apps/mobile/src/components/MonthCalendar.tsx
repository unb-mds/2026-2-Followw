import { getHoliday } from '@followw/core/calendar.ts';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import {
    monthCaption,
    monthFromIndex,
    monthIndex,
    monthOf,
    monthWeeks,
    WEEKDAYS_SHORT
} from '@/lib/month';
import { SlideSwitch } from '@/lib/motion';
import { cn } from '@/lib/utils';

export const holidayName = (date: string) => getHoliday(date)?.name;

export interface MonthCalendarDayContext {
    date: string;
    outside: boolean;
    today: boolean;
    holiday?: string;
}

export interface CalendarMarker {
    id: string;
    className: string;
    label: string;
}

type MonthCalendarProps = {
    startMonth: string;
    endMonth: string;
    today?: string;
    showOutsideDays?: boolean;
    onMonthChange?: (month: string) => void;
    className?: string;
    renderDay: (day: MonthCalendarDayContext) => ReactNode;
} & ({ initialMonth: string; month?: never } | { initialMonth?: never; month: string });

/** Calendário de um mês por vez, com feriados em vermelho e troca de mês deslizando. */
export function MonthCalendar({
    initialMonth,
    month,
    startMonth,
    endMonth,
    today,
    showOutsideDays = false,
    onMonthChange,
    className,
    renderDay
}: MonthCalendarProps) {
    const [selected, setSelected] = useState(() => monthIndex(initialMonth ?? startMonth));
    const [direction, setDirection] = useState(0);
    const first = monthIndex(startMonth);
    const last = monthIndex(endMonth);
    const clamp = (index: number) => Math.min(last, Math.max(first, index));
    const current = clamp(month ? monthIndex(month) : selected);
    const currentMonth = monthFromIndex(current);

    function moveMonth(step: -1 | 1) {
        const clamped = clamp(current + step);
        if (clamped === current) return;
        setDirection(step);
        if (!month) setSelected(clamped);
        onMonthChange?.(monthFromIndex(clamped));
    }

    const weeks = showOutsideDays
        ? monthWeeks(currentMonth, { includeOutsideDays: true })
        : monthWeeks(currentMonth);

    return (
        <View className={cn('mx-auto w-full gap-4', className)}>
            <View
                accessibilityLabel="Navegação dos meses"
                className="flex-row items-center justify-between"
            >
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    accessibilityLabel="Ir para o mês anterior"
                    disabled={current === first}
                    onPress={() => moveMonth(-1)}
                >
                    <Icon as={ChevronLeft} className="size-4" />
                </Button>
                <Text
                    accessibilityLiveRegion="polite"
                    className="flex-1 text-center text-sm font-medium"
                >
                    {monthCaption(currentMonth)}
                </Text>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    accessibilityLabel="Ir para o próximo mês"
                    disabled={current === last}
                    onPress={() => moveMonth(1)}
                >
                    <Icon as={ChevronRight} className="size-4" />
                </Button>
            </View>
            <SlideSwitch id={currentMonth} direction={direction}>
                <View>
                    <View className="flex-row gap-1 border-b border-border pb-3">
                        {WEEKDAYS_SHORT.map((label) => (
                            <Text
                                key={label}
                                className="flex-1 text-center text-xs font-normal text-muted-foreground"
                            >
                                {label}
                            </Text>
                        ))}
                    </View>
                    {weeks.map((week, weekIdx) => (
                        // oxlint-disable-next-line react/no-array-index-key -- posição fixa da semana
                        <View key={weekIdx} className="mt-1 flex-row gap-1">
                            {week.map((date, dayIdx) =>
                                date ? (
                                    <View key={date} className="relative flex-1">
                                        {renderDay({
                                            date,
                                            outside: monthOf(date) !== currentMonth,
                                            today: date === today,
                                            holiday: holidayName(date)
                                        })}
                                    </View>
                                ) : (
                                    // oxlint-disable-next-line react/no-array-index-key -- célula vazia fora do mês
                                    <View key={dayIdx} className="aspect-square flex-1" />
                                )
                            )}
                        </View>
                    ))}
                </View>
            </SlideSwitch>
        </View>
    );
}

/** Número do dia empilhado com os pontos marcadores abaixo, como `CalendarDayContent` do web. */
export function CalendarDayContent({
    day,
    markers,
    textClassName
}: {
    day: number;
    markers?: readonly { id: string; className: string }[];
    textClassName?: string;
}) {
    return (
        <View className="items-center justify-center gap-0.5">
            <Text className={cn('text-sm leading-none tabular-nums', textClassName)}>{day}</Text>
            <View className="h-1.5 flex-row items-center justify-center gap-0.5">
                {markers?.map(({ id, className }) => (
                    <View key={id} className={cn('size-1.5 rounded-full', className)} />
                ))}
            </View>
        </View>
    );
}
