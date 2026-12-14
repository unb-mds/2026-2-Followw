import { Link } from '@tanstack/react-router';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

import { FollowwLogo } from '#/components/FollowwLogo';
import { CampusPhoto, ICC_CORRIDOR, ICC_EXTERIOR, Tape } from '#/components/wrapped/effects';

const MESSAGES = [
    'Contando suas presenças',
    'Fingindo não ver as faltas',
    'Chamando seus colegas',
    'Lendo os murais das turmas',
    'Conferindo as menções'
];

export function WrappedLoading({ year }: { year: number }) {
    const [message, setMessage] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(
            () => setMessage((index) => (index + 1) % MESSAGES.length),
            2200
        );
        return () => window.clearInterval(timer);
    }, []);

    return (
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-10 overflow-hidden bg-wrapped-concrete px-8 text-white">
            <CampusPhoto
                src={ICC_EXTERIOR}
                className="-top-6 -left-20 h-56 w-4/5 -rotate-6 opacity-30"
            />
            <CampusPhoto
                src={ICC_CORRIDOR}
                className="-right-16 -bottom-6 h-64 w-3/5 rotate-6 opacity-25"
                delay={0.3}
            />
            <div aria-hidden className="absolute inset-0 wrapped-grain opacity-30" />
            {/* o cartaz do Followw sendo colado de novo e de novo */}
            <m.div
                aria-hidden
                className="relative drop-shadow-2xl"
                animate={{ rotate: [-4, 3, -4], y: [0, -6, 0] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            >
                <div className="bg-wrapped-paper p-8 wrapped-torn">
                    <FollowwLogo className="size-24" />
                </div>
                <Tape className="-top-3 -left-5 w-20 -rotate-12" delay={0.3} />
                <Tape className="-right-5 -bottom-2 w-20 -rotate-12" delay={0.5} />
            </m.div>
            <div className="relative flex w-full max-w-xs flex-col items-center gap-4 text-center">
                <h1 className="text-3xl font-black tracking-tighter">
                    Preparando seu Wrapped {year}
                </h1>
                <progress className="sr-only" aria-label="Carregando o Wrapped" />
                <div aria-hidden className="h-3 w-full overflow-hidden bg-white/15 wrapped-tape">
                    <m.div
                        className="h-full w-2/5 bg-wrapped-tape"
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
