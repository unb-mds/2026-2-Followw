import type { ReactNode } from 'react';

import { m } from 'motion/react';

import { Rise, Words } from '#/components/wrapped/effects';
import { useReducedMotionPreference } from '#/lib/motion';

const INTRO_MESSAGE = 'Seu ano na UnB foi intenso. Bora relembrar como ele foi?';
const ROWS = Array.from({ length: 15 }, (_, index) => index);
const REPEATS = [0, 1, 2];

export function WrappedOpening({
    year,
    firstName,
    children
}: {
    year: number;
    firstName?: string;
    children?: ReactNode;
}) {
    const reduced = useReducedMotionPreference();
    const animate = firstName != null && !reduced;

    return (
        <div className="@container absolute inset-0 isolate grid place-items-center overflow-hidden bg-wrapped-cover px-6 text-center text-white">
            <div aria-hidden className="wrapped-cover-pattern pointer-events-none">
                {ROWS.map((row) => (
                    <div key={row} className="wrapped-cover-row">
                        {REPEATS.map((repeat) => (
                            <span key={repeat} className="flex items-center gap-4">
                                WRAPPED<span className="font-medium">{year}</span>
                                <i className="wrapped-cover-mark block shrink-0" />
                            </span>
                        ))}
                    </div>
                ))}
            </div>
            <div className="relative flex w-full max-w-xs flex-col items-center gap-5">
                <div className="wrapped-cover-year">
                    <span className="sr-only">{year}</span>
                    {Array.from(String(year), (digit, index) => (
                        <m.span
                            key={String(year).slice(0, index + 1)}
                            aria-hidden
                            className="wrapped-cover-digit"
                            initial={animate ? { opacity: 0, scale: 1.7 } : false}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{
                                type: 'spring',
                                bounce: 0.35,
                                visualDuration: 0.45,
                                delay: animate ? 0.3 + index * 0.15 : 0
                            }}
                        >
                            <span>{digit}</span>
                        </m.span>
                    ))}
                </div>
                {firstName == null ? (
                    <h1 className="text-4xl leading-tight font-black tracking-tighter">
                        Seu ano na UnB
                    </h1>
                ) : (
                    <>
                        <h2 className="text-4xl leading-tight font-black tracking-tighter text-balance">
                            {animate ? (
                                <Words text={`Oi, ${firstName}.`} delay={1.1} />
                            ) : (
                                `Oi, ${firstName}.`
                            )}
                        </h2>
                        {animate ? (
                            <Rise delay={1.7} className="text-lg text-balance">
                                {INTRO_MESSAGE}
                            </Rise>
                        ) : (
                            <p className="text-lg text-balance">{INTRO_MESSAGE}</p>
                        )}
                    </>
                )}
                {children}
            </div>
        </div>
    );
}
