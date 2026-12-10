import type { ScheduledClass, Day } from '@followw/core/lib/schedule.ts';
import type { WeekLesson } from '@followw/core/queries/lessons.ts';

import { dayTimeline } from '@followw/core/lib/day-timeline.ts';
import { formatDuration, nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { isWeekLessonCancelled } from '@followw/core/queries/lessons.ts';
import { useNavigate } from '@tanstack/react-router';
import { m } from 'motion/react';
import { Fragment } from 'react';

import { ErrorCard, SIGAA_DOWN_MESSAGE } from '#/components/ErrorState';
import { ClassProgress } from '#/components/home/ClassProgress';
import { LessonCard } from '#/components/home/LessonCard';
import { LoginPromptCard } from '#/components/home/LoginPromptCard';
import { SectionHeader } from '#/components/SectionHeader';
import { Card } from '#/components/ui/card';
import { rise, useEntrance } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

interface TodayClassesSectionProps {
    loggedIn: boolean;
    noClassReason?: string;
    isLoadingError: boolean;
    onRetry: () => void;
    classes: ScheduledClass<WeekLesson>[];
    date?: string;
    now?: Day & { time: string };
    className?: string;
}

export const TodayClassesSection: React.FC<TodayClassesSectionProps> = (props) => {
    const { className, loggedIn, noClassReason, isLoadingError, classes } = props;
    const emptyDay = loggedIn && (noClassReason || (!isLoadingError && !classes.length));
    return (
        <section className={className}>
            {!emptyDay && <SectionHeader title="Aulas do dia" />}
            <TodayClassesContent {...props} />
        </section>
    );
};

function TodayClassesContent({
    loggedIn,
    noClassReason,
    isLoadingError,
    onRetry,
    classes,
    date,
    now = nowInBrasilia()
}: TodayClassesSectionProps) {
    const navigate = useNavigate();
    const entrance = useEntrance();

    if (!loggedIn) return <LoginPromptCard />;
    if (noClassReason) return <EmptyDay description={noClassReason} />;
    if (isLoadingError) return <ErrorCard message={SIGAA_DOWN_MESSAGE} onRetry={onRetry} />;
    const day = date ?? now.date;
    if (!classes.length) return <EmptyDay description={restMessage(day)} />;

    const timeline = dayTimeline(classes, day, now);
    return (
        <div className="relative">
            <Card
                size="sm"
                aria-hidden="true"
                className="absolute inset-y-0 right-0 left-3.5 py-0 lg:left-4.5"
            />
            <m.div key={day} className="relative flex flex-col" {...entrance}>
                {timeline.map(({ item, start, end, status, progress, gap, overlap }, index) => (
                    <Fragment key={item.id}>
                        {index > 0 && (
                            <div className="flex gap-3 lg:gap-4">
                                <ClassProgress progress={progress > 0 ? 1 : 0} absent={false} />
                                <div className={cn(CONTENT, 'flex')}>
                                    <Divider gap={gap} overlap={overlap} />
                                </div>
                            </div>
                        )}
                        <div className="flex gap-3 lg:gap-4">
                            <ClassProgress
                                progress={isWeekLessonCancelled(item) ? 0 : progress}
                                absent={item.status === 'falta'}
                            />
                            <div
                                className={cn(
                                    CONTENT,
                                    'overflow-hidden',
                                    index === 0 && 'rounded-t-2xl',
                                    index === timeline.length - 1 && 'rounded-b-2xl'
                                )}
                            >
                                <m.div custom={index} variants={rise}>
                                    <LessonCard
                                        lesson={item}
                                        start={start}
                                        end={end}
                                        status={status}
                                        onClick={() =>
                                            navigate({
                                                to: '/turmas/$id',
                                                params: { id: item.classroom.id }
                                            })
                                        }
                                    />
                                </m.div>
                            </div>
                        </div>
                    </Fragment>
                ))}
            </m.div>
        </div>
    );
}

function restMessage(date: string) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    return weekday === 0 || weekday === 6 ? 'Bom descanso!' : 'Bons estudos!';
}

function EmptyDay({ description }: { description: string }) {
    return (
        <Card className="gap-0 p-4">
            <p className="font-semibold">Sem aulas por hoje</p>
            <p className="text-sm text-muted-foreground">{description}</p>
        </Card>
    );
}

/** Entre duas aulas: o intervalo, a sobreposição ou só a linha. */
function Divider({ gap, overlap }: { gap: number; overlap: boolean }) {
    const line =
        'flex flex-1 items-center gap-3 py-1 text-xs before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border';
    if (overlap) return <p className={cn(line, 'text-warning')}>Horários sobrepostos</p>;
    if (gap > 0)
        return (
            <p className={cn(line, 'text-muted-foreground')}>Intervalo de {formatDuration(gap)}</p>
        );
    return <div className="my-auto h-px flex-1 bg-border" />;
}

const CONTENT = 'min-w-0 flex-1';
