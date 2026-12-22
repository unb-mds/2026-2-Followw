import { loadQuery } from '@followw/core/queries/load.ts';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';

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

function RecapPage() {
    const { mes } = Route.useSearch();
    const { month, recap, loading, failed } = useRecap({
        enabled: true,
        requested: mes,
        attendance: true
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

    let message = 'Montando o seu recap...';
    if (failed) message = 'Não foi possível carregar as suas turmas. Tente de novo.';
    else if (month === null) message = 'Nenhum recap disponível agora.';
    else if (!loading) message = 'Ainda não há aulas suas neste mês para resumir.';
    return (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-wrapped-purple px-8 text-center text-white">
            <output className="text-2xl font-black tracking-tight text-balance">{message}</output>
            <Link
                to="/"
                className="rounded-full bg-white px-5 py-2 font-bold text-wrapped-ink focus-visible:focus-ring"
            >
                Voltar ao início
            </Link>
        </div>
    );
}
