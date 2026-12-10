import type { ComponentProps } from 'react';

import { getHoliday } from '@followw/core/calendar.ts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { ptBR } from 'react-day-picker/locale';

import { Button } from '#/components/ui/button';
import { Calendar, calendarNavButtonClassName } from '#/components/ui/calendar';
import { calendarDateKey } from '#/lib/calendar-date';
import { ease, useReducedMotionPreference } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const monthDate = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

export const holidayName = (date: Date) => getHoliday(calendarDateKey(date))?.name;

const HiddenMonthCaption = () => <span hidden />;

type MonthCalendarProps = ComponentProps<typeof Calendar> & {
    startMonth: Date;
    endMonth: Date;
} & ({ initialMonth: Date; month?: never } | { initialMonth?: never; month: Date });

/** Calendário de um mês por vez, com feriados em vermelho e troca de mês deslizando. */
export function MonthCalendar({
    initialMonth,
    month,
    startMonth,
    endMonth,
    onMonthChange,
    className,
    modifiers,
    modifiersClassNames,
    components,
    ...props
}: MonthCalendarProps) {
    const reducedMotion = useReducedMotionPreference();
    const monthPanel = useRef<HTMLDivElement>(null);
    const [selected, setSelected] = useState(() => monthIndex(initialMonth ?? startMonth));
    const first = monthIndex(startMonth);
    const last = monthIndex(endMonth);
    const clamp = (index: number) => Math.min(last, Math.max(first, index));
    const current = clamp(month ? monthIndex(month) : selected);
    const changeMonth = (next: number) => {
        const clamped = clamp(next);
        if (!month) setSelected(clamped);
        if (clamped !== current) onMonthChange?.(monthDate(clamped));
    };
    const moveMonth = (step: -1 | 1) => {
        changeMonth(current + step);
        if (!reducedMotion) {
            monthPanel.current?.animate?.(
                { opacity: [0, 1], transform: [`translateX(${step * 24}px)`, 'none'] },
                { duration: 250, easing: `cubic-bezier(${ease.join(', ')})` }
            );
        }
    };
    const caption = monthLabel.format(monthDate(current));

    const calendar = (
        <Calendar
            {...props}
            locale={ptBR}
            month={monthDate(current)}
            startMonth={startMonth}
            endMonth={endMonth}
            onMonthChange={(nextMonth) => changeMonth(monthIndex(nextMonth))}
            hideNavigation
            modifiers={{ ...modifiers, holiday: (date: Date) => !!holidayName(date) }}
            modifiersClassNames={{ ...modifiersClassNames, holiday: '*:text-destructive' }}
            components={{ MonthCaption: HiddenMonthCaption, ...components }}
        />
    );

    return (
        <div className={cn('mx-auto flex w-full flex-col gap-4', className)}>
            <nav aria-label="Navegação dos meses" className="flex items-center justify-between">
                <Button
                    variant="ghost"
                    size="icon"
                    className={calendarNavButtonClassName}
                    aria-label="Ir para o mês anterior"
                    disabled={current === first}
                    onClick={() => moveMonth(-1)}
                >
                    <ChevronLeft />
                </Button>
                <output
                    aria-live="polite"
                    aria-atomic="true"
                    className="flex-1 text-center text-sm font-medium"
                >
                    {caption}
                </output>
                <Button
                    variant="ghost"
                    size="icon"
                    className={calendarNavButtonClassName}
                    aria-label="Ir para o próximo mês"
                    disabled={current === last}
                    onClick={() => moveMonth(1)}
                >
                    <ChevronRight />
                </Button>
            </nav>
            <div ref={monthPanel} data-calendar-month>
                {calendar}
            </div>
        </div>
    );
}
