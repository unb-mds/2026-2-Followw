import { loadQuery } from '@followw/core/queries/load.ts';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

import { ErrorState } from '#/components/ErrorState';
import { buildRecapStories } from '#/components/recap/stories';
import { WRAPPED_TRANSITION_MS, useCardTransition } from '#/components/wrapped/card-transition';
import { WrappedPlayer } from '#/components/wrapped/WrappedPlayer';
import { useRecap } from '#/lib/recap';
import { recapConfig } from '#/lib/recap-config';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/recap')({
    // calculado com o que o aparelho consulta: não há o que renderizar no servidor
    ssr: false,
    validateSearch: (search: Record<string, unknown>): { mes?: string } =>
        typeof search.mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(search.mes)
            ? { mes: search.mes }
            : {},
    loader: async ({ context: { queryClient } }) => {
        const user = await loadQuery(queryClient, meQueryOptions);
        if (!user || !recapConfig.enabled) throw redirect({ to: '/', replace: true });
    },
    head: () => ({ meta: [{ title: 'Recap do mês | Followw' }] }),
    errorComponent: ErrorState,
    component: RecapPage
});

// só oferece pular a presença quando a espera já passou do normal
const SKIP_AFTER_MS = 2500;

function SkipAttendance({ onSkip }: { onSkip: () => void }) {
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setVisible(true), SKIP_AFTER_MS);
        return () => clearTimeout(timer);
    }, []);
    if (!visible) return null;
    return (
        <button
            type="button"
            onClick={onSkip}
            className="rounded-full border border-white/60 px-5 py-2 font-bold focus-visible:focus-ring"
        >
            Ver agora, sem a presença
        </button>
    );
}

function RecapPage() {
    const { mes } = Route.useSearch();
    const [skipped, setSkipped] = useState(false);
    const { month, recap, loading, failed, progress } = useRecap({
        enabled: true,
        requested: mes,
        attendance: !skipped
    });
    const transition = useCardTransition('open');
    if (recap)
        return (
            <WrappedPlayer
                stories={buildRecapStories(recap)}
                startDelay={transition ? WRAPPED_TRANSITION_MS : 0}
                product="Recap"
            />
        );

    const checking = loading && progress.total > 0;
    let message = checking
        ? `Conferindo a sua frequência: ${progress.answered} de ${progress.total} turmas...`
        : 'Montando o seu recap...';
    if (failed) message = 'Não foi possível carregar as suas turmas. Tente de novo.';
    else if (month === null) message = 'Nenhum recap disponível agora.';
    else if (!loading) message = 'Ainda não há aulas suas neste mês para resumir.';
    return (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-wrapped-purple px-8 text-center text-white">
            <output className="text-2xl font-black tracking-tight text-balance">{message}</output>
            {checking && <SkipAttendance onSkip={() => setSkipped(true)} />}
            <Link
                to="/"
                className="rounded-full bg-white px-5 py-2 font-bold text-wrapped-ink focus-visible:focus-ring"
            >
                Voltar ao início
            </Link>
        </div>
    );
}
