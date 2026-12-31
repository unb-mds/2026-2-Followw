import { RefreshCw } from 'lucide-react';
import { animate, m, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useState } from 'react';

import { Button } from '#/components/ui/button';
import { Card } from '#/components/ui/card';
import { ease, useReducedMotionPreference } from '#/lib/motion';

export function SemesterProgress({
    remaining,
    percent,
    countdownLabel
}: {
    remaining: number;
    percent?: number;
    countdownLabel: string;
}) {
    const hasProgress = percent !== undefined;
    const progressValue = percent ?? 0;
    const [showPercentage, setShowPercentage] = useState(false);
    const [pointerOverProgress, setPointerOverProgress] = useState(false);
    const reducedMotion = useReducedMotionPreference();
    const count = useMotionValue(progressValue);
    const percentageText = useTransform(count, (value) => `${Math.round(value)}%`);
    const fill = useTransform(count, (value) => `scaleX(${value / 100})`);

    useEffect(() => {
        if (reducedMotion || count.get() !== progressValue) count.jump(progressValue);
        return () => count.stop();
    }, [count, progressValue, reducedMotion]);

    const showingPercentage = hasProgress && showPercentage;
    const canReplay = hasProgress && !reducedMotion && progressValue > 0;

    function playProgress() {
        if (!canReplay) return;
        count.jump(0);
        animate(count, progressValue, { duration: 0.45, ease });
    }

    return (
        <Card
            size="sm"
            data-preview-progress={
                hasProgress ? pointerOverProgress || showingPercentage : undefined
            }
            data-hovering-progress={hasProgress ? pointerOverProgress : undefined}
            onPointerEnter={
                hasProgress
                    ? (event) => setPointerOverProgress(event.pointerType !== 'touch')
                    : undefined
            }
            onPointerLeave={hasProgress ? () => setPointerOverProgress(false) : undefined}
            className="group/semester relative isolate col-span-2 min-h-24 justify-center border border-transparent bg-clip-padding px-5 py-4 sm:px-6"
        >
            {hasProgress && (
                <>
                    {/* oxlint-disable-next-line followw/no-raw-ui-element -- barra semântica sr-only para o preenchimento animado */}
                    <progress
                        aria-label="Progresso do período de aulas"
                        max={100}
                        value={progressValue}
                        className="sr-only"
                    />
                    <m.span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 origin-left bg-primary/5 opacity-0 transition-opacity duration-300 group-has-focus-visible/semester:opacity-100 group-data-[preview-progress=true]/semester:opacity-100 motion-reduce:transition-none"
                        style={{ transform: fill }}
                    />
                    {/* oxlint-disable-next-line followw/no-raw-ui-element -- overlay clicável cobrindo o card */}
                    <button
                        type="button"
                        aria-label="Mostrar porcentagem do período de aulas"
                        aria-pressed={showingPercentage}
                        data-overlay
                        className="absolute inset-0 z-20 cursor-pointer rounded-[inherit] outline-none"
                        onClick={() => {
                            if (showingPercentage) count.jump(progressValue);
                            else playProgress();
                            setShowPercentage(!showingPercentage);
                        }}
                    />
                    {showingPercentage ? (
                        canReplay && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Repetir animação do progresso"
                                className="pointer-events-none absolute top-2 right-2 z-30 cursor-pointer text-primary opacity-0 transition-opacity duration-300 group-data-[hovering-progress=true]/semester:pointer-events-auto group-data-[hovering-progress=true]/semester:opacity-100 hover:bg-transparent focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:focus-ring motion-reduce:transition-none dark:hover:bg-transparent"
                                onClick={playProgress}
                            >
                                <RefreshCw className="size-4" aria-hidden="true" />
                            </Button>
                        )
                    ) : (
                        <span
                            aria-hidden="true"
                            className="absolute top-3 right-4 z-10 text-sm leading-none font-medium text-primary tabular-nums opacity-0 transition-opacity duration-300 group-has-focus-visible/semester:opacity-100 group-data-[preview-progress=true]/semester:opacity-100 motion-reduce:transition-none"
                        >
                            {progressValue}%
                        </span>
                    )}
                </>
            )}
            <div className="relative z-10" aria-live="polite" aria-atomic="true">
                <div
                    key={showingPercentage ? 'percentage' : 'countdown'}
                    className="flex flex-col gap-1 motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in motion-safe:slide-in-from-bottom-1"
                >
                    <h3 className="text-3xl leading-none font-medium text-foreground tabular-nums sm:text-4xl">
                        {showingPercentage ? (
                            <>
                                <m.span aria-hidden="true" className="font-semibold">
                                    {percentageText}
                                </m.span>
                                <span className="sr-only">{progressValue}%</span>
                            </>
                        ) : (
                            <>
                                <span className="font-semibold">{remaining}</span>{' '}
                                {remaining === 1 ? 'dia' : 'dias'}
                            </>
                        )}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        {showingPercentage ? 'do período de aulas' : countdownLabel}
                    </p>
                </div>
            </div>
        </Card>
    );
}
