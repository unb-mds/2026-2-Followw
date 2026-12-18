import type { ReactNode } from 'react';

import { m } from 'motion/react';

import { Rise, Words } from '#/components/wrapped/effects';
import { WrappedCoverPattern } from '#/components/wrapped/WrappedCoverPattern';
import { useReducedMotionPreference } from '#/lib/motion';

const INTRO_MESSAGE = 'Seu ano na UnB foi intenso. Bora relembrar como ele foi?';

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
            <WrappedCoverPattern year={year} animated={animate} />
            <div className="relative flex w-full max-w-xs flex-col items-center gap-5">
                <m.div
                    className="wrapped-cover-year"
                    initial={animate ? { scale: 1.7 } : false}
                    animate={{ scale: 1 }}
                    transition={{
                        type: 'spring',
                        bounce: 0.35,
                        visualDuration: 0.45,
                        delay: animate ? 0.3 : 0
                    }}
                >
                    <span className="sr-only">{year}</span>
                    {Array.from(String(year), (digit, index) => (
                        <m.span
                            key={String(year).slice(0, index + 1)}
                            aria-hidden
                            className="wrapped-cover-digit"
                            initial={animate ? { opacity: 0 } : false}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.3, delay: animate ? 0.3 + index * 0.15 : 0 }}
                        >
                            <span>{digit}</span>
                        </m.span>
                    ))}
                </m.div>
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
