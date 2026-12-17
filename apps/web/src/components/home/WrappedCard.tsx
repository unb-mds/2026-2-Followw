import { wrappedYear } from '@followw/core/lib/wrapped.ts';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { shared, useCardTransition } from '#/components/wrapped/card-transition';
import { Tape } from '#/components/wrapped/effects';
import { RansomYear } from '#/components/wrapped/RansomYear';
import { WrappedBackdrop } from '#/components/wrapped/WrappedBackdrop';

export function WrappedCard({ year = wrappedYear() }: { year?: number }) {
    const transition = useCardTransition();
    return (
        <Link
            to="/wrapped"
            viewTransition={transition}
            aria-label={`Ver meu Wrapped ${year}`}
            style={shared('card')}
            className="group relative isolate flex flex-col gap-5 overflow-hidden rounded-2xl bg-wrapped-blue p-5 text-white shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:focus-ring sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
            <WrappedBackdrop />

            <div className="flex flex-col gap-3">
                <div style={shared('year')} className="w-fit">
                    <RansomYear year={year} size="card" />
                </div>
                <div className="flex flex-col gap-1">
                    <h2
                        style={shared('title')}
                        className="w-fit text-2xl leading-tight font-black tracking-tighter text-balance"
                    >
                        Seu ano na UnB virou história
                    </h2>
                    <p style={shared('subtitle')} className="w-fit max-w-sm text-sm text-white/80">
                        Relembre os números que marcaram seu ano
                    </p>
                </div>
            </div>

            <span style={shared('cta')} className="relative w-fit shrink-0 drop-shadow-lg">
                <span className="flex items-center gap-2 bg-white px-5 py-3 font-black text-wrapped-blue wrapped-torn">
                    Ver meu Wrapped
                    <ArrowRight
                        className="size-5 transition-transform group-hover:translate-x-1"
                        aria-hidden
                    />
                </span>
                <Tape className="-top-3 -left-4 w-12 -rotate-12" />
            </span>
        </Link>
    );
}
