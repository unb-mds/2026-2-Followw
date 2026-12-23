import { formatClassroomDate } from '@followw/core/lib/classroom-details.ts';
import { availableEvaluations } from '@followw/core/lib/institutional-evaluation.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, redirect } from '@tanstack/react-router';
import { ChevronRight, ClipboardList } from 'lucide-react';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { ErrorState } from '#/components/ErrorState';
import { BackHeader } from '#/components/HeaderBar';
import { Card } from '#/components/ui/card';
import { requireUser } from '#/lib/require-user';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/avaliacao-institucional')({
    ssr: false,
    loader: async ({ context: { queryClient }, location }) => {
        await requireUser(queryClient, location.href);
        const loaded = await loadQuery(queryClient, evaluationsQueryOptions).catch(
            (error: unknown) => {
                if (error instanceof ApiError && error.isUnauthorized)
                    throw redirect({ to: '/login', search: { returnTo: location.href } });
                throw error;
            }
        );
        const evaluations = availableEvaluations(loaded, nowInBrasilia().date);
        if (evaluations.length === 1) {
            throw redirect({
                to: '/avaliacao-institucional/$id',
                params: { id: evaluations[0].sigaa_id },
                replace: true
            });
        }
    },
    head: () => ({ meta: [{ title: 'Avaliação institucional | Followw' }] }),
    staticData: { header: EvaluationHeader, hideNavigation: true },
    errorComponent: ErrorState,
    component: EvaluationsPage
});

function EvaluationHeader() {
    return <BackHeader to="/" title="Avaliação institucional" />;
}

function EvaluationsPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    if (!user) return <LoginRedirect />;
    return <EvaluationList />;
}

function EvaluationList() {
    const { data } = useSuspenseQuery(evaluationsQueryOptions);
    const evaluations = availableEvaluations(data, nowInBrasilia().date);
    return (
        <section
            aria-label="Avaliações disponíveis"
            className="mx-auto flex max-w-3xl flex-col gap-3"
        >
            {evaluations.length === 0 && (
                <Card className="p-5 text-sm text-muted-foreground">
                    Nenhuma avaliação disponível no SIGAA no momento.
                </Card>
            )}
            {evaluations.length > 0 && (
                <ul className="flex flex-col gap-3">
                    {evaluations.map((evaluation) => (
                        <li key={evaluation.sigaa_id} className="flex flex-col">
                            <Link
                                to="/avaliacao-institucional/$id"
                                params={{ id: evaluation.sigaa_id }}
                                preload={false}
                                className="flex items-center gap-4 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/8 transition-colors hover:bg-muted focus-visible:focus-ring"
                            >
                                <ClipboardList
                                    className="size-5 shrink-0 text-primary"
                                    aria-hidden="true"
                                />
                                <span className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="font-medium">{evaluation.title}</span>
                                    <span className="text-sm text-muted-foreground">
                                        {evaluation.semester} · Até{' '}
                                        {formatClassroomDate(evaluation.response_ends_on)}
                                    </span>
                                </span>
                                <ChevronRight
                                    className="size-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
