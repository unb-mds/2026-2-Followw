import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

import { shared, useCardTransition } from '#/components/wrapped/card-transition';
import { RansomYear } from '#/components/wrapped/RansomYear';
import { WrappedBackdrop } from '#/components/wrapped/WrappedBackdrop';

const MESSAGES = [
    'Contando suas presenças',
    'Fingindo não ver as faltas',
    'Chamando seus colegas',
    'Lendo os murais das turmas',
    'Conferindo as menções'
];

export function WrappedLoading({ year }: { year: number }) {
    const transition = useCardTransition();
    const [message, setMessage] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(
            () => setMessage((index) => (index + 1) % MESSAGES.length),
            2200
        );
        return () => window.clearInterval(timer);
    }, []);

    return (
        <main
            style={shared('card')}
            className="fixed inset-0 isolate flex flex-col items-center justify-center gap-10 overflow-hidden bg-wrapped-blue px-8 text-center text-white"
        >
            <WrappedBackdrop />
            <Link
                to="/"
                viewTransition={transition}
                aria-label="Voltar"
                className="absolute top-4 left-4 flex size-10 items-center justify-center rounded-full hover:bg-current/10 focus-visible:focus-ring"
            >
                <ChevronLeft className="size-6" />
            </Link>
            <div className="flex flex-col items-center gap-5">
                <div style={shared('year')} className="w-fit">
                    <RansomYear year={year} size="card" />
                </div>
                <div className="flex flex-col items-center gap-2">
                    <h1
                        style={shared('title')}
                        className="w-fit text-3xl leading-tight font-black tracking-tighter text-balance"
                    >
                        Seu ano na UnB virou história
                    </h1>
                    <p
                        style={shared('subtitle')}
                        className="w-fit max-w-xs text-balance text-white/80"
                    >
                        Relembre os números que marcaram seu ano
                    </p>
                </div>
            </div>
            <div className="relative flex w-full max-w-xs flex-col items-center gap-4">
                <progress className="sr-only" aria-label={`Preparando seu Wrapped ${year}`} />
                <div aria-hidden className="h-3 w-full overflow-hidden bg-white/20 wrapped-tape">
                    <m.div
                        className="h-full w-2/5 bg-white"
                        initial={{ x: '-100%' }}
                        animate={{ x: '250%' }}
                        transition={{ duration: 1.4, ease: 'easeInOut', repeat: Infinity }}
                    />
                </div>
                <div className="h-6" aria-live="polite">
                    <AnimatePresence mode="wait">
                        <m.p
                            key={message}
                            className="text-white/70"
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                        >
                            {MESSAGES[message]}…
                        </m.p>
                    </AnimatePresence>
                </div>
            </div>
        </main>
    );
}

export function WrappedError() {
    return (
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-wrapped-earth px-8 text-center text-white">
            <h1 className="text-4xl font-black tracking-tighter">Esse cartaz descolou.</h1>
            <p className="max-w-xs text-lg text-white/85">
                Não conseguimos buscar suas turmas agora. Tente de novo em alguns instantes.
            </p>
            <div className="flex gap-3">
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink focus-visible:focus-ring"
                >
                    Tentar de novo
                </button>
                <Link
                    to="/"
                    className="rounded-full bg-white/15 px-6 py-3 font-bold focus-visible:focus-ring"
                >
                    Voltar
                </Link>
            </div>
        </main>
    );
}
