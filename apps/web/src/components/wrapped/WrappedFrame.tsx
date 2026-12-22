import type { ReactNode } from 'react';

import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';

import { useCardTransition } from '#/components/wrapped/card-transition';
import { cn } from '#/lib/shadcn';

export function WrappedFrame({
    tone,
    background,
    controls,
    address = 'followw.app/wrapped',
    children
}: {
    tone: string;
    background: string;
    controls?: ReactNode;
    /** Endereço no topo, que também sai nas imagens. */
    address?: string;
    children: ReactNode;
}) {
    const transition = useCardTransition('close');

    return (
        <div className="fixed inset-0 flex items-center justify-center gap-6 overflow-hidden bg-wrapped-ink max-sm:max-h-dvh">
            <div
                aria-hidden
                className={cn(
                    'absolute inset-0 scale-125 opacity-50 blur-3xl transition-colors duration-700 max-sm:hidden',
                    background
                )}
            />
            <div className="relative h-full w-full overflow-hidden sm:aspect-9/16 sm:h-11/12 sm:w-auto sm:max-w-full sm:rounded-4xl sm:shadow-2xl">
                {children}
                <header
                    className={cn(
                        'pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center px-2 pt-2 transition-colors duration-500',
                        tone
                    )}
                >
                    <Link
                        to="/"
                        viewTransition={transition}
                        aria-label="Voltar"
                        className="pointer-events-auto flex size-10 items-center justify-center rounded-full hover:bg-current/10 focus-visible:focus-ring"
                    >
                        <ChevronLeft className="size-6" />
                    </Link>
                    <span className="absolute left-1/2 -translate-x-1/2 text-sm font-bold tracking-wide whitespace-nowrap">
                        {address}
                    </span>
                </header>
            </div>
            <div className="relative z-10 hidden w-12 shrink-0 flex-col gap-3 sm:flex">
                {controls}
            </div>
        </div>
    );
}
