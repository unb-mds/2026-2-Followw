import { classKey, type GridSemester } from '@followw/core/lib/planned-schedule.ts';
import { describeSchedule } from '@followw/core/lib/schedule.ts';
import { CalendarDays, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';

import { ClassCard } from '#/components/home/ClassCard';
import { usePlannedSchedule } from '#/components/schedule/usePlannedSchedule';
import { WeeklySchedule } from '#/components/schedule/WeeklySchedule';
import { Button } from '#/components/ui/button';
import { Progress } from '#/components/ui/progress';
import { easeIn, spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

/** Uma seção por semestre, com a grade semanal e as turmas; as em curso ou em processamento não saem. */
export function ScheduleOverview({ grid }: { grid: GridSemester[] }) {
    const { maxHours, toggle } = usePlannedSchedule();
    return (
        <>
            {grid.map((semester) => (
                <section
                    key={semester.semester}
                    aria-label={`Planejamento de ${semester.semester}`}
                    className="flex flex-col gap-4 not-first:border-t not-first:pt-4"
                >
                    <div className="flex items-center justify-between gap-3 text-sm">
                        <h3>Planejamento · {semester.semester}</h3>
                        <span
                            className={cn(
                                'text-muted-foreground tabular-nums',
                                maxHours != null && semester.hours > maxHours && 'text-destructive'
                            )}
                        >
                            {maxHours == null
                                ? `${semester.hours}h`
                                : `${semester.hours}h de ${maxHours}h`}
                        </span>
                    </div>
                    {maxHours != null && maxHours > 0 && (
                        <Progress
                            aria-label={`Carga horária de ${semester.semester}`}
                            value={Math.min(100, (semester.hours / maxHours) * 100)}
                            className="h-1"
                        />
                    )}
                    <WeeklySchedule
                        label={`Grade semanal ${semester.semester}`}
                        entries={semester.classes.map((entry) => ({
                            ...entry,
                            key: classKey(entry)
                        }))}
                    />
                    <ul
                        aria-label={`Turmas de ${semester.semester}`}
                        className="relative flex flex-col gap-2"
                    >
                        <AnimatePresence initial={false} mode="popLayout">
                            {semester.classes.map((item) => (
                                <m.li
                                    key={classKey(item)}
                                    layout
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{
                                        opacity: 0,
                                        scale: 0.96,
                                        transition: { duration: 0.15, ease: easeIn }
                                    }}
                                    transition={spring}
                                >
                                    <ClassCard
                                        compact
                                        variant="planned"
                                        status={item.status}
                                        code={item.code}
                                        title={item.name}
                                        time={
                                            describeSchedule(item.schedule) ?? 'Horário a definir'
                                        }
                                        location={item.room ?? undefined}
                                        professors={item.professors.map(({ name }) => name)}
                                        action={
                                            item.status ? undefined : (
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                    aria-label={`Remover da grade: ${item.code}, turma ${item.number}`}
                                                    onClick={() => toggle(item)}
                                                >
                                                    <X aria-hidden="true" />
                                                </Button>
                                            )
                                        }
                                    />
                                </m.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                </section>
            ))}
            {grid.length === 0 && (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 py-8 text-center">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <CalendarDays aria-hidden="true" className="size-5" />
                    </span>
                    <h3 className="text-sm font-medium">Monte sua grade</h3>
                    <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
                        Abra uma matéria e use o botão + para adicionar uma turma.
                    </p>
                </div>
            )}
        </>
    );
}
