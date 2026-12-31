import type { WrappedProgress } from '@followw/core/queries/wrapped.ts';

import { plural } from '@followw/core/lib/plural.ts';
import { Link } from '@tanstack/react-router';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

import { WrappedFrame } from '#/components/wrapped/WrappedFrame';
import { WrappedOpening } from '#/components/wrapped/WrappedOpening';
import { useReducedMotionPreference } from '#/lib/motion';

const MESSAGES = [
    'Contando suas presenças',
    'Fingindo não ver as faltas',
    'Chamando seus colegas',
    'Conferindo as menções'
];

const LOADING_VARIANTS = {
    shown: { opacity: 1, y: 0 },
    finished: {
        opacity: 0,
        y: -10,
        transition: { delay: 0.18, duration: 0.24 }
    }
};

interface WrappedLoadingProps {
    year: number;
    progress?: WrappedProgress | null;
    ready?: boolean;
    finishing?: boolean;
    onFinished?: () => void;
}

function progressLabel(progress: WrappedProgress | null) {
    if (!progress) return 'Procurando suas turmas';
    if (progress.synced >= progress.total && !progress.grades_synced) {
        return 'Conferindo as menções';
    }
    const total = plural(progress.total, 'turma sincronizada', 'turmas sincronizadas');
    return `${progress.synced} de ${total}`;
}

export function WrappedLoading({
    year,
    progress = null,
    ready = false,
    finishing = false,
    onFinished
}: WrappedLoadingProps) {
    const reduced = useReducedMotionPreference();
    const total = progress?.total || 1;
    const ratio = ready || (progress && !progress.total) ? 1 : (progress?.synced ?? 0) / total;
    const [message, setMessage] = useState(0);
    useEffect(() => {
        if (ready) return undefined;
        const timer = window.setInterval(
            () => setMessage((index) => (index + 1) % (MESSAGES.length * 2)),
            2200
        );
        return () => window.clearInterval(timer);
    }, [ready]);

    const status = ready
        ? 'Retrospectiva pronta'
        : message % 2 === 0
          ? progressLabel(progress)
          : `${MESSAGES[Math.floor(message / 2)]}…`;

    return (
        <WrappedFrame tone="text-white" background="bg-wrapped-cover">
            <main className="absolute inset-0">
                <WrappedOpening year={year}>
                    <m.div
                        className="mt-3 flex w-full max-w-64 flex-col items-center gap-4"
                        initial={false}
                        variants={LOADING_VARIANTS}
                        animate={finishing ? 'finished' : 'shown'}
                        onAnimationComplete={(variant) => {
                            if (variant === 'finished') onFinished?.();
                        }}
                    >
                        {/* oxlint-disable-next-line followw/no-raw-ui-element -- barra semântica sr-only do cartaz do Wrapped */}
                        <progress
                            className="sr-only"
                            aria-label={`Preparando seu Wrapped ${year}`}
                            max={total}
                            value={ready ? total : progress?.synced}
                        />
                        <div
                            aria-hidden
                            className="h-2 w-full overflow-hidden bg-wrapped-olive/30 wrapped-tape"
                        >
                            <m.div
                                className="h-full bg-wrapped-cover-progress"
                                initial={false}
                                animate={{ width: `${ratio * 100}%` }}
                                transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
                            />
                        </div>
                        <output className="block h-5 text-sm font-bold tabular-nums">
                            {reduced ? (
                                status
                            ) : (
                                <AnimatePresence initial={false} mode="wait">
                                    <m.span
                                        key={status}
                                        className="block"
                                        initial={{ opacity: 0, y: 5 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -5 }}
                                        transition={{ duration: 0.15 }}
                                    >
                                        {status}
                                    </m.span>
                                </AnimatePresence>
                            )}
                        </output>
                    </m.div>
                </WrappedOpening>
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 wrapped-grain opacity-25"
                />
            </main>
        </WrappedFrame>
    );
}

export function WrappedError({ processing = false }: { processing?: boolean }) {
    return (
        <main className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-wrapped-earth px-8 text-center text-white">
            <h1 className="text-4xl font-black tracking-tighter">
                {processing ? 'Matrículas em processamento' : 'Esse cartaz descolou.'}
            </h1>
            <p className="max-w-xs text-lg text-white/85">
                {processing
                    ? 'O SIGAA pausou a consulta de menções. Volte após o processamento das matrículas.'
                    : 'Estamos com problemas para carregar sua retrospectiva'}
            </p>
            <div className="flex gap-3">
                {!processing && (
                    /* oxlint-disable-next-line followw/no-raw-ui-element -- botão estilizado do tema próprio do Wrapped */
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="rounded-full bg-white px-6 py-3 font-bold text-wrapped-ink focus-visible:focus-ring"
                    >
                        Tentar de novo
                    </button>
                )}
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
