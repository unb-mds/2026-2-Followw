import type { ReactNode } from 'react';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';

import { Button } from '#/components/ui/button';
import { calendarNavButtonClassName } from '#/components/ui/calendar';
import { useDesktopEligibility } from '#/lib/desktop';
import { ease, useReducedMotionPreference, useSlideDirection } from '#/lib/motion';

const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const monthDate = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

const position = (offset: number) => ({
    x: `${offset * 84}%`,
    scale: offset === 0 ? 1 : 0.84,
    rotateY: offset * 42,
    opacity: offset === 0 ? 1 : 0
});

export function LessonCalendarCarousel({
    initialMonth,
    startMonth,
    endMonth,
    children
}: {
    initialMonth: Date;
    startMonth: Date;
    endMonth: Date;
    children: (month: Date, fixedWeeks: boolean) => ReactNode;
}) {
    const desktop = useDesktopEligibility();
    const reducedMotion = useReducedMotionPreference();
    const [selected, setSelected] = useState(() => monthIndex(initialMonth));
    const first = monthIndex(startMonth);
    const last = monthIndex(endMonth);
    const clamp = (index: number) => Math.min(last, Math.max(first, index));
    const current = clamp(selected);
    const moveMonth = (step: -1 | 1) => setSelected((index) => clamp(clamp(index) + step));
    const direction = useSlideDirection(current);
    const animated = desktop && !reducedMotion;
    const caption = monthLabel.format(monthDate(current));
    const transition = { duration: 0.35, ease };

    return (
        <div className="flex w-full flex-col gap-4">
            <nav
                aria-label="Navegação dos meses"
                className="relative z-20 mx-auto flex w-full max-w-sm items-center justify-between lg:w-3/5"
            >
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
                    className="grid min-w-0 flex-1 overflow-hidden text-sm font-medium"
                >
                    <span className="sr-only">{caption}</span>
                    {animated ? (
                        <AnimatePresence initial={false} custom={direction}>
                            <m.span
                                aria-hidden="true"
                                key={current}
                                className="col-start-1 row-start-1 w-full text-center whitespace-nowrap"
                                initial={{ x: `${direction * 100}%` }}
                                animate={{ x: 0 }}
                                variants={{
                                    exit: (step: number) => ({
                                        x: `${step * -100}%`
                                    })
                                }}
                                exit="exit"
                                transition={transition}
                            >
                                {caption}
                            </m.span>
                        </AnimatePresence>
                    ) : (
                        <span aria-hidden="true" className="text-center">
                            {caption}
                        </span>
                    )}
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
            <div className="relative mx-auto grid w-full max-w-sm lg:w-3/5">
                {animated ? (
                    <AnimatePresence initial={false} custom={direction}>
                        <m.div
                            key={current}
                            data-calendar-position="current"
                            className="col-start-1 row-start-1 w-full min-w-0 rounded-xl bg-card"
                            style={{ transformPerspective: 2000 }}
                            initial={position(direction)}
                            animate={position(0)}
                            variants={{ exit: (step: number) => position(-step) }}
                            exit="exit"
                            transition={transition}
                        >
                            {children(monthDate(current), true)}
                        </m.div>
                    </AnimatePresence>
                ) : (
                    <div data-calendar-position="current">
                        {children(monthDate(current), desktop)}
                    </div>
                )}
            </div>
        </div>
    );
}
