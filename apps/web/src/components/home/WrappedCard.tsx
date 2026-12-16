import { wrappedYear } from '@followw/core/lib/wrapped.ts';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { ICC_EXTERIOR, Tape } from '#/components/wrapped/effects';
import { cn } from '#/lib/shadcn';

// cada dígito num pedaço de papel verde, torto como na abertura do Wrapped
const DIGITS = [
    { tilt: '-rotate-6', paper: 'bg-wrapped-lime' },
    { tilt: 'rotate-3', paper: 'bg-wrapped-tape' },
    { tilt: '-rotate-2', paper: 'bg-wrapped-mint' },
    { tilt: 'rotate-6', paper: 'bg-wrapped-lime' }
];

export function WrappedCard({ year = wrappedYear() }: { year?: number }) {
    return (
        <Link
            to="/wrapped"
            aria-label={`Ver meu Wrapped ${year}`}
            className="group relative isolate flex flex-col gap-5 overflow-hidden rounded-2xl bg-wrapped-blue p-5 text-white shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:focus-ring sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
            <img
                aria-hidden
                src={ICC_EXTERIOR}
                alt=""
                className="not-found-photo pointer-events-none absolute -top-4 -right-10 -z-10 h-48 w-2/3 rotate-6 object-cover opacity-25 mix-blend-luminosity grayscale sm:h-full sm:w-1/2"
            />
            <div
                aria-hidden
                className="absolute -bottom-16 -left-10 -z-10 size-48 rounded-full bg-wrapped-sky/80 blur-3xl"
            />
            <div
                aria-hidden
                className="absolute -top-20 right-1/3 -z-10 size-40 rounded-full bg-wrapped-lilac/50 blur-3xl"
            />
            <div aria-hidden className="absolute inset-0 -z-10 wrapped-grain opacity-30" />

            <div className="flex flex-col gap-3">
                <span aria-hidden className="flex gap-1.5">
                    {String(year)
                        .split('')
                        .map((digit, index, digits) => {
                            const { tilt, paper } = DIGITS[index % DIGITS.length];
                            return (
                                <span
                                    key={digits.slice(0, index + 1).join('')}
                                    className={cn(
                                        'drop-shadow-lg transition-transform group-hover:rotate-0',
                                        tilt
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'block px-1.5 pt-1.5 pb-0.5 text-4xl leading-none font-black tracking-tighter text-wrapped-ink wrapped-torn sm:text-5xl',
                                            paper
                                        )}
                                    >
                                        {digit}
                                    </span>
                                </span>
                            );
                        })}
                </span>
                <div className="flex flex-col gap-1">
                    <h2 className="text-2xl leading-tight font-black tracking-tighter text-balance">
                        Seu ano na UnB virou história
                    </h2>
                    <p className="max-w-sm text-sm text-white/80">
                        Relembre os números que marcaram seu ano
                    </p>
                </div>
            </div>

            <span className="relative w-fit shrink-0 drop-shadow-lg">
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
