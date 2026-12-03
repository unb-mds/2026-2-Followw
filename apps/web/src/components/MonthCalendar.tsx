import type { ComponentProps } from 'react';

import { getHoliday } from '@followw/core/calendar.ts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';
import { ptBR } from 'react-day-picker/locale';

import { Button } from '#/components/ui/button';
import { Calendar, calendarNavButtonClassName } from '#/components/ui/calendar';
import { calendarDateKey } from '#/lib/calendar-date';
import { ease, slide, useReducedMotionPreference, useSlideDirection } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const monthDate = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

export const holidayName = (date: Date) => getHoliday(calendarDateKey(date))?.name;

const HiddenMonthCaption = () => <span hidden />;

// o mês exibido e a navegação ficam por conta deste componente
type MonthCalendarProps = ComponentProps<typeof Calendar> & {
    initialMonth: Date;
    startMonth: Date;
    endMonth: Date;
};

/** Calendário de um mês por vez, com feriados em vermelho e troca de mês deslizando. */
export function MonthCalendar({
    initialMonth,
    startMonth,
    endMonth,
    className,
    modifiers,
    modifiersClassNames,
    components,
    ...props
}: MonthCalendarProps) {
    const reducedMotion = useReducedMotionPreference();
    const [selected, setSelected] = useState(() => monthIndex(initialMonth));
    const first = monthIndex(startMonth);
    const last = monthIndex(endMonth);
    const clamp = (index: number) => Math.min(last, Math.max(first, index));
    const current = clamp(selected);
    const moveMonth = (step: -1 | 1) => setSelected((index) => clamp(clamp(index) + step));
    const direction = useSlideDirection(current);
    const caption = monthLabel.format(monthDate(current));

    const calendar = (
        <Calendar
            {...props}
            locale={ptBR}
            month={monthDate(current)}
            startMonth={startMonth}
            endMonth={endMonth}
            onMonthChange={(month) => setSelected(clamp(monthIndex(month)))}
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
            <div className="grid">
                {reducedMotion ? (
                    <div data-calendar-month>{calendar}</div>
                ) : (
                    <AnimatePresence initial={false} custom={direction}>
                        <m.div
                            key={current}
                            data-calendar-month
                            className="col-start-1 row-start-1 min-w-0"
                            custom={direction}
                            variants={slide}
                            initial="enter"
                            animate="center"
                            exit="exit"
                            transition={{ duration: 0.25, ease }}
                        >
                            {calendar}
                        </m.div>
                    </AnimatePresence>
                )}
            </div>
        </div>
    );
}
