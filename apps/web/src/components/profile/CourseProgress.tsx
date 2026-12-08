import type { WorkloadCategory } from '@followw/core/lib/profile.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';

import { categoryGain, hoursLabel, percentOf, progressSummary } from '@followw/core/lib/profile.ts';
import { RefreshCw } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';

import type { UserProfile } from '#/queries/me';

import { AnimatedNumber } from '#/components/AnimatedNumber';
import { Button } from '#/components/ui/button';
import { Card } from '#/components/ui/card';
import { ease, useEntrance, useReducedMotionPreference } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

const NO_CLASSROOMS: readonly Classroom[] = [];
const progressTransition = { duration: 0.6, ease };

function IntegralizationRing({
    percent,
    completed,
    projected,
    forecast
}: {
    percent: number;
    completed: number;
    projected: number | null;
    forecast: boolean;
}) {
    const entrance = useEntrance();
    const reducedMotion = useReducedMotionPreference();
    const label = `${percent.toLocaleString('pt-BR')}%`;
    const segments = [
        { value: projected ?? 0, stroke: 'var(--forecast)' },
        { value: completed, stroke: 'var(--primary)' }
    ];

    return (
        <div className="relative flex size-20 shrink-0 items-center justify-center lg:size-28">
            <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
                <title>{`Integralização ${forecast ? 'prevista' : 'do curso'}: ${label}`}</title>
                <circle cx="50" cy="50" r="44" fill="none" stroke="var(--muted)" strokeWidth="8" />
                {segments
                    .filter(({ value }) => value > 0)
                    .map(({ value, stroke }) => (
                        <m.circle
                            key={stroke}
                            cx="50"
                            cy="50"
                            r="44"
                            fill="none"
                            stroke={stroke}
                            strokeWidth="8"
                            strokeLinecap="round"
                            pathLength="100"
                            initial={
                                entrance.initial && !reducedMotion && { strokeDasharray: '0 100' }
                            }
                            animate={{ strokeDasharray: `${Math.min(100, value)} 100` }}
                            transition={progressTransition}
                        />
                    ))}
            </svg>
            <span
                aria-hidden="true"
                className={cn(
                    'text-2xl leading-none font-medium tabular-nums lg:text-3xl',
                    forecast && 'text-forecast-foreground'
                )}
            >
                <AnimatedNumber
                    key={String(forecast)}
                    value={percent}
                    format={(value) =>
                        value === percent
                            ? percent.toLocaleString('pt-BR')
                            : Math.trunc(value).toLocaleString('pt-BR')
                    }
                />
                %
            </span>
        </div>
    );
}

export function CourseProgress({
    user,
    classrooms = NO_CLASSROOMS
}: {
    user: UserProfile;
    classrooms?: readonly Classroom[];
}) {
    const { integralization, workload, progress, projected, categories, showForecast, hoursGain } =
        progressSummary(user, classrooms);
    const [showProjection, setShowProjection] = useState(false);
    const inProgress = showForecast && showProjection;
    const showProjectedPercent = inProgress && projected != null;
    const percent = showProjectedPercent
        ? Math.min(projected < 100 ? 99.9 : 100, Math.round(projected * 10) / 10)
        : integralization;
    const hours = progress ? progress.completed + (inProgress ? hoursGain : 0) : null;

    return (
        <Card size="sm" className="gap-0 divide-y divide-border px-4 py-3 lg:px-5 lg:py-4">
            {(integralization != null || progress || showForecast) && (
                <div className="pb-3 last:pb-0 lg:pb-5">
                    <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            <span className="flex items-center gap-2 text-foreground">
                                <span
                                    aria-hidden="true"
                                    className="h-1 w-5 rounded-full bg-primary"
                                />
                                Concluído
                            </span>
                            {showForecast && (
                                <span className="flex items-center gap-2 text-forecast-foreground">
                                    <span
                                        aria-hidden="true"
                                        className="h-1 w-5 rounded-full bg-forecast"
                                    />
                                    Em andamento
                                </span>
                            )}
                        </div>
                        {showForecast && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-lg"
                                aria-label={
                                    inProgress
                                        ? 'Mostrar integralização concluída'
                                        : 'Mostrar integralização em andamento'
                                }
                                className={
                                    inProgress
                                        ? 'text-forecast-foreground hover:text-forecast-foreground'
                                        : 'text-primary hover:text-primary'
                                }
                                onClick={() => setShowProjection((previous) => !previous)}
                            >
                                <RefreshCw className="size-5" aria-hidden="true" />
                            </Button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 lg:gap-5">
                        {percent != null && (
                            <IntegralizationRing
                                percent={percent}
                                completed={integralization ?? 0}
                                projected={projected}
                                forecast={showProjectedPercent}
                            />
                        )}
                        {progress && hours != null && (
                            <div className="min-w-0">
                                <p
                                    className={cn(
                                        'text-2xl font-medium tracking-tight tabular-nums lg:text-3xl',
                                        inProgress && 'text-forecast-foreground'
                                    )}
                                >
                                    <AnimatedNumber
                                        key={String(inProgress)}
                                        value={hours}
                                        format={(value) =>
                                            hoursLabel(value === hours ? value : Math.round(value))
                                        }
                                    />
                                </p>
                                <p className="text-sm text-muted-foreground lg:mt-1">
                                    {inProgress
                                        ? `Horas previstas de ${hoursLabel(progress.total)}`
                                        : `de ${hoursLabel(progress.total)} concluídas`}
                                </p>
                            </div>
                        )}
                        {!progress && percent != null && (
                            <p className="text-sm text-muted-foreground">Integralização do curso</p>
                        )}
                    </div>
                </div>
            )}
            {categories && (
                <dl className="flex flex-col gap-3 py-3 last:pb-0 lg:gap-4 lg:py-4">
                    {categories.map((category) => (
                        <CategoryProgress
                            key={category.label}
                            category={category}
                            forecast={inProgress}
                        />
                    ))}
                    {!progress && workload && (
                        <div className="flex items-baseline justify-between gap-4">
                            <dt className="text-sm text-muted-foreground">Total do currículo</dt>
                            <dd className="text-sm font-medium tabular-nums">
                                {hoursLabel(workload.total)}
                            </dd>
                        </div>
                    )}
                </dl>
            )}
        </Card>
    );
}

function CategoryProgress({
    category,
    forecast
}: {
    category: WorkloadCategory;
    forecast: boolean;
}) {
    const { label, pending, required } = category;
    const entrance = useEntrance();
    const reducedMotion = useReducedMotionPreference();
    if (required == null)
        return <CategoryRow label={label} value={`${hoursLabel(pending)} pendentes`} />;
    if (required === 0) return <CategoryRow label={label} value="Não exigido" muted />;

    const gain = categoryGain(category);
    const completed = Math.max(0, required - pending);
    const hours = forecast ? completed + gain : completed;
    const barMotion = {
        initial: entrance.initial && !reducedMotion && { width: 0 },
        transition: progressTransition
    };
    return (
        <div className="flex flex-col gap-1 lg:gap-2">
            <CategoryRow
                label={label}
                value={
                    <>
                        <span
                            className={
                                forecast && gain > 0 ? 'text-forecast-foreground' : undefined
                            }
                        >
                            {hoursLabel(hours)}
                        </span>
                        {' / '}
                        {hoursLabel(required)}
                    </>
                }
            />
            <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-muted">
                {gain > 0 && (
                    <m.div
                        className="absolute inset-y-0 left-0 rounded-full bg-forecast"
                        animate={{ width: `${percentOf(completed + gain, required)}%` }}
                        {...barMotion}
                    />
                )}
                <m.div
                    className="relative h-full rounded-full bg-primary"
                    animate={{ width: `${percentOf(completed, required)}%` }}
                    {...barMotion}
                />
            </div>
        </div>
    );
}

function CategoryRow({
    label,
    value,
    muted
}: {
    label: string;
    value: React.ReactNode;
    muted?: boolean;
}) {
    return (
        <div className="flex items-baseline justify-between gap-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd
                className={cn(
                    'text-sm tabular-nums',
                    muted ? 'text-muted-foreground' : 'font-medium'
                )}
            >
                {value}
            </dd>
        </div>
    );
}
