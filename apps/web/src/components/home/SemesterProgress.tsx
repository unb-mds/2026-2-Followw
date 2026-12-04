import { RefreshCw } from 'lucide-react';
import { animate, m, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useState } from 'react';

import { Card } from '#/components/ui/card';
import { ease, useReducedMotionPreference } from '#/lib/motion';

export function SemesterProgress({
    remaining,
    percent,
    countdownLabel
}: {
    remaining: number;
    percent: number;
    countdownLabel: string;
}) {
    const [showPercentage, setShowPercentage] = useState(false);
    const [pointerOverProgress, setPointerOverProgress] = useState(false);
    const reducedMotion = useReducedMotionPreference();
    const count = useMotionValue(percent);
    const percentageText = useTransform(count, (value) => `${Math.round(value)}%`);
    const fill = useTransform(count, (value) => `scaleX(${value / 100})`);

    useEffect(() => {
        if (reducedMotion || count.get() !== percent) count.jump(percent);
        return () => count.stop();
    }, [count, percent, reducedMotion]);

    const canReplay = !reducedMotion && percent > 0;

    function playProgress() {
        if (!canReplay) return;
        count.jump(0);
        animate(count, percent, { duration: 0.45, ease });
    }

    return (
        <Card
            size="sm"
            data-preview-progress={pointerOverProgress || showPercentage}
            data-hovering-progress={pointerOverProgress}
            onPointerEnter={(event) => setPointerOverProgress(event.pointerType !== 'touch')}
            onPointerLeave={() => setPointerOverProgress(false)}
            className="ui-semester-progress group/semester relative isolate col-span-2 min-h-24 justify-center px-5 py-4 sm:px-6"
        >
            <progress
                aria-label="Progresso do período de aulas"
                max={100}
                value={percent}
                className="sr-only"
            />
            <m.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 origin-left bg-primary/5 opacity-0 transition-opacity duration-300 group-has-focus-visible/semester:opacity-100 group-data-[preview-progress=true]/semester:opacity-100 motion-reduce:transition-none"
                style={{ transform: fill }}
            />
            <button
                type="button"
                aria-label="Mostrar porcentagem de aulas ministradas"
                aria-pressed={showPercentage}
                data-overlay
                className="absolute inset-0 z-20 cursor-pointer rounded-[inherit] outline-none"
                onClick={() => {
                    if (showPercentage) count.jump(percent);
                    else playProgress();
                    setShowPercentage(!showPercentage);
                }}
            />
            {showPercentage ? (
                canReplay && (
                    <button
                        type="button"
                        aria-label="Repetir animação do progresso"
                        className="pointer-events-none absolute top-2 right-2 z-30 flex size-8 cursor-pointer items-center justify-center rounded-lg text-primary opacity-0 transition-opacity duration-300 group-data-[hovering-progress=true]/semester:pointer-events-auto group-data-[hovering-progress=true]/semester:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:focus-ring motion-reduce:transition-none"
                        onClick={playProgress}
                    >
                        <RefreshCw className="size-4" aria-hidden="true" />
                    </button>
                )
            ) : (
                <span
                    aria-hidden="true"
                    className="absolute top-3 right-4 z-10 text-sm leading-none font-medium text-primary tabular-nums opacity-0 transition-opacity duration-300 group-has-[:focus-visible]/semester:opacity-100 group-data-[preview-progress=true]/semester:opacity-100 motion-reduce:transition-none"
                >
                    {percent}%
                </span>
            )}
            <div className="relative z-10" aria-live="polite" aria-atomic="true">
                <div
                    key={showPercentage ? 'percentage' : 'countdown'}
                    className="flex flex-col gap-1 motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in motion-safe:slide-in-from-bottom-1"
                >
                    <h3 className="text-3xl leading-none font-medium text-foreground tabular-nums sm:text-4xl">
                        {showPercentage ? (
                            <>
                                <m.span aria-hidden="true" className="font-semibold">
                                    {percentageText}
                                </m.span>
                                <span className="sr-only">{percent}%</span>
                            </>
                        ) : (
                            <>
                                <span className="font-semibold">{remaining}</span>{' '}
                                {remaining === 1 ? 'dia' : 'dias'}
                            </>
                        )}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        {showPercentage ? 'das aulas ministradas' : countdownLabel}
                    </p>
                </div>
            </div>
        </Card>
    );
}
