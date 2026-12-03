import { Link } from '@tanstack/react-router';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

import { FollowwLogo } from '#/components/FollowwLogo';
import { Blob, Sparkle, Vinyl } from '#/components/wrapped/effects';

const MESSAGES = [
    'Contando suas presenças',
    'Fingindo não ver as faltas',
    'Chamando seus colegas',
    'Lendo os murais das turmas',
    'Afinando as menções'
];

export function WrappedLoading({ year, progress }: { year: number; progress: number }) {
    const [message, setMessage] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(
            () => setMessage((index) => (index + 1) % MESSAGES.length),
            2200
        );
        return () => window.clearInterval(timer);
    }, []);

    return (
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-10 overflow-hidden bg-wrapped-ink px-8 text-white">
            <Blob className="-top-24 -left-24 size-96 bg-wrapped-violet/60" />
            <Blob className="-right-24 -bottom-24 size-96 bg-wrapped-pink/50" delay={0.5} />
            <Sparkle className="top-1/4 right-1/4 size-6 text-wrapped-lime" />
            <Vinyl className="size-56" labelClassName="bg-wrapped-pink" duration={2.4}>
                <FollowwLogo className="size-10" />
            </Vinyl>
            <div className="relative flex w-full max-w-xs flex-col items-center gap-4 text-center">
                <h1 className="text-3xl font-black tracking-tighter">
                    Preparando seu Wrapped {year}
                </h1>
                <progress
                    className="sr-only"
                    aria-label="Carregando o Wrapped"
                    value={Math.round(progress * 100)}
                    max={100}
                />
                <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                    <m.div
                        className="h-full origin-left rounded-full bg-linear-to-r from-wrapped-pink via-wrapped-orange to-wrapped-lime"
                        animate={{ scaleX: Math.max(progress, 0.04) }}
                        transition={{ type: 'spring', bounce: 0, visualDuration: 0.5 }}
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
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-wrapped-red px-8 text-center text-white">
            <h1 className="text-4xl font-black tracking-tighter">O disco arranhou.</h1>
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
