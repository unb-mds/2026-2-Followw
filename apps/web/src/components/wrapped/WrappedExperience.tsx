import type { WrappedProgress } from '@followw/core/queries/wrapped.ts';

import { useEffect, useState } from 'react';

import { WRAPPED_TRANSITION_MS, useCardTransition } from '#/components/wrapped/card-transition';
import { WrappedLoading } from '#/components/wrapped/WrappedLoading';
import { type Story, WrappedPlayer } from '#/components/wrapped/WrappedPlayer';

export function WrappedExperience({
    year,
    progress,
    stories
}: {
    year: number;
    progress: WrappedProgress | null;
    stories: Story[] | null;
}) {
    const [readyOnOpen] = useState(stories != null);
    const [loadingExited, setLoadingExited] = useState(readyOnOpen);
    const [waited, setWaited] = useState(readyOnOpen);
    const transition = useCardTransition('open');

    useEffect(() => {
        if (waited || !transition) return undefined;
        const timer = setTimeout(() => setWaited(true), WRAPPED_TRANSITION_MS);
        return () => clearTimeout(timer);
    }, [transition, waited]);

    if (stories && (!transition || loadingExited)) {
        return (
            <WrappedPlayer
                stories={stories}
                startDelay={readyOnOpen && transition ? WRAPPED_TRANSITION_MS : 0}
            />
        );
    }

    return (
        <WrappedLoading
            year={year}
            progress={progress}
            ready={stories != null}
            finishing={stories != null && waited}
            onFinished={() => setLoadingExited(true)}
        />
    );
}
