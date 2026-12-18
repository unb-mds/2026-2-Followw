import type { PersonaKey } from '@followw/core/lib/wrapped.ts';

import { wrappedYear } from '@followw/core/lib/wrapped.ts';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { useCardTransition } from '#/components/wrapped/card-transition';
import { PERSONA_STYLES, PersonaIcon } from '#/components/wrapped/PersonaArt';
import { WrappedCoverPattern } from '#/components/wrapped/WrappedCoverPattern';
import { cn } from '#/lib/shadcn';

export function WrappedCard({
    year = wrappedYear(),
    loggedIn = true
}: {
    year?: number;
    loggedIn?: boolean;
}) {
    const transition = useCardTransition('open');
    const action = loggedIn ? 'Ver meu Wrapped' : 'Entrar para ver meu Wrapped';
    return (
        <Link
            to={loggedIn ? '/wrapped' : '/login'}
            search={loggedIn ? undefined : { returnTo: '/wrapped' }}
            viewTransition={loggedIn ? transition : undefined}
            aria-label={`${action} ${year}`}
            className="group @container relative isolate block overflow-hidden rounded-3xl wrapped-home-blue text-white shadow-lg focus-visible:focus-ring"
        >
            <WrappedCoverPattern year={year} />

            <div className="flex flex-col gap-6 p-6 @xl:p-8 @3xl:flex-row @3xl:items-center">
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <h2 className="max-w-xl text-3xl leading-none font-black tracking-tighter text-balance @xl:text-5xl">
                        Seu Wrapped {year} já tá te esperando.
                    </h2>
                    <p className="max-w-md text-base text-white/80 @xl:text-lg">
                        Relembre os números que marcaram suas aulas no campus
                    </p>
                </div>

                <div className="flex flex-col items-end gap-4">
                    <div aria-hidden className="relative hidden h-52 w-72 @3xl:block">
                        <PersonaTeaser
                            persona="maratona"
                            year={year}
                            className="top-6 left-0 -rotate-12 group-hover:-translate-x-2 group-hover:-rotate-16"
                        />
                        <PersonaTeaser
                            persona="quase_la"
                            year={year}
                            className="top-6 right-0 rotate-12 group-hover:translate-x-2 group-hover:rotate-16"
                        />
                        <PersonaTeaser
                            year={year}
                            className="top-0 left-1/2 z-10 -translate-x-1/2 group-hover:-translate-y-1"
                        />
                    </div>

                    <span className="relative -rotate-1 drop-shadow-lg transition-transform group-hover:-translate-y-0.5 group-hover:rotate-0">
                        <GreenTape className="-top-3 -left-4 z-10 -rotate-12" />
                        <span className="flex items-center gap-2 bg-white px-6 py-3 text-xl font-black tracking-tight text-wrapped-blue wrapped-torn">
                            {loggedIn ? 'Iniciar' : 'Entrar para ver'}
                            <ArrowRight
                                aria-hidden
                                className="size-5 transition-transform group-hover:translate-x-1"
                            />
                        </span>
                    </span>
                </div>
            </div>
        </Link>
    );
}

function GreenTape({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn('absolute h-5 w-16 bg-wrapped-tape/85 wrapped-tape', className)}
        />
    );
}

/** Carta de personalidade em miniatura; sem `persona`, é a carta prata com a interrogação. */
function PersonaTeaser({
    persona,
    year,
    className
}: {
    persona?: PersonaKey;
    year: number;
    className: string;
}) {
    const material = persona ? PERSONA_STYLES[persona].cardToken : 'silver';
    return (
        <div
            className={cn(
                '@container absolute aspect-5/7 w-32 shadow-2xl transition-transform duration-300',
                className
            )}
        >
            <div
                data-material={material}
                data-compact
                className="persona-foil relative flex size-full flex-col overflow-hidden text-black"
                style={{ '--persona-metal': `var(--color-wrapped-${material})` }}
            >
                <div className="persona-brand flex items-center justify-between font-black tracking-tight">
                    <span>
                        followw<span className="font-medium"> wrapped</span>
                    </span>
                    <span className="font-mono tracking-widest">{year}</span>
                </div>
                <div className="flex flex-1 items-center justify-center">
                    {persona ? (
                        <PersonaIcon persona={persona} className="persona-symbol size-3/5" />
                    ) : (
                        <span className="persona-symbol text-6xl leading-none font-black">?</span>
                    )}
                </div>
                {!persona && (
                    <span className="persona-title pb-1 font-black tracking-tight">A sua</span>
                )}
            </div>
        </div>
    );
}
