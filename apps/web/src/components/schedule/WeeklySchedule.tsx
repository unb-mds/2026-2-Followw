import { visibleGridDays } from '@followw/core/lib/planned-schedule.ts';
import { parseSchedule } from '@followw/core/lib/schedule.ts';
import {
    dayLanes,
    formatMinutes,
    timePosition,
    timelineHeight,
    timeTicks,
    weeklyTimeline
} from '@followw/core/lib/weekly-timeline.ts';
import { useMemo } from 'react';

import { cn } from '#/lib/shadcn';

const TIMELINE_INSET = 16;
const BLOCK_GAP = 3;

export interface WeeklyEntry {
    key: string;
    code: string;
    name: string;
    number: string;
    schedule?: string | null;
}

export function WeeklySchedule({
    entries,
    label,
    onSelect
}: {
    entries: WeeklyEntry[];
    label: string;
    onSelect?: (key: string) => void;
}) {
    const times = useMemo(
        () =>
            entries.flatMap((entry) =>
                parseSchedule(entry.schedule).map((time) => Object.assign(time, { entry }))
            ),
        [entries]
    );
    const days = visibleGridDays(times);
    const columns = { gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` };
    const range = weeklyTimeline(times);
    const ticks = timeTicks(range);
    const unscheduled = entries.filter((entry) => parseSchedule(entry.schedule).length === 0);

    return (
        <section aria-label={label} className="min-w-0">
            {range && (
                <div className="weekly-scroll max-h-144 overflow-auto overscroll-x-contain rounded-xl border">
                    <div className="min-w-md">
                        <div
                            style={columns}
                            className="sticky top-0 z-20 grid border-b border-foreground/10 bg-muted text-center text-xs"
                        >
                            <span className="py-3 pr-3 text-right text-muted-foreground">Hora</span>
                            {days.map(({ label: day }) => (
                                <span key={day} className="py-3 font-semibold text-foreground">
                                    {day}
                                </span>
                            ))}
                        </div>
                        <div
                            className="relative grid"
                            style={{
                                ...columns,
                                height: timelineHeight(range) + TIMELINE_INSET * 2
                            }}
                        >
                            <div className="relative border-r border-foreground/10 bg-muted/50">
                                {ticks.map(({ minute, top }) => (
                                    <span
                                        key={minute}
                                        className="absolute right-3 -translate-y-1/2 text-xs font-medium text-muted-foreground tabular-nums"
                                        style={{ top: top + TIMELINE_INSET }}
                                    >
                                        {formatMinutes(minute)}
                                    </span>
                                ))}
                            </div>
                            {days.map(({ weekday, label: day }) => (
                                <div key={weekday} className="relative">
                                    {dayLanes(times.filter((time) => time.weekday === weekday)).map(
                                        ({ entry, start, end, lane, lanes }) => {
                                            const top = timePosition(start, range);
                                            const style = {
                                                top: top + TIMELINE_INSET + BLOCK_GAP,
                                                height: Math.max(
                                                    16,
                                                    timePosition(end, range) - top - BLOCK_GAP * 2
                                                ),
                                                left: `calc(${(lane / lanes) * 100}% + ${BLOCK_GAP}px)`,
                                                width: `calc(${100 / lanes}% - ${BLOCK_GAP * 2}px)`
                                            };
                                            const description = `${day}, ${start}–${end}: ${entry.name}, ${entry.code}, turma ${entry.number}`;
                                            const content = (
                                                <>
                                                    <span className="block truncate text-xs font-semibold">
                                                        {entry.code}
                                                    </span>
                                                    <span className="block truncate text-xs text-foreground/70">
                                                        T{entry.number}
                                                    </span>
                                                </>
                                            );
                                            const className =
                                                'absolute flex flex-col justify-center gap-0.5 overflow-hidden rounded-lg border border-primary/50 bg-primary/10 px-1 py-2 text-center text-primary shadow-xs';
                                            return onSelect ? (
                                                // oxlint-disable-next-line followw/no-raw-ui-element -- bloco posicionado na grade semanal
                                                <button
                                                    key={`${entry.key}-${start}`}
                                                    type="button"
                                                    title={description}
                                                    aria-label={description}
                                                    style={style}
                                                    className={cn(
                                                        className,
                                                        'transition-colors hover:border-primary hover:bg-primary/20 focus-visible:z-10 focus-visible:focus-ring'
                                                    )}
                                                    onClick={() => onSelect(entry.key)}
                                                >
                                                    {content}
                                                </button>
                                            ) : (
                                                <figure
                                                    key={`${entry.key}-${start}`}
                                                    aria-label={description}
                                                    title={description}
                                                    style={style}
                                                    className={className}
                                                >
                                                    {content}
                                                </figure>
                                            );
                                        }
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
            {unscheduled.length > 0 && (
                <ul className="mt-3 flex flex-col gap-3 text-sm text-muted-foreground">
                    {unscheduled.map((entry) => (
                        <li key={entry.key}>
                            {entry.code} · T{entry.number}: horário a definir.
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
