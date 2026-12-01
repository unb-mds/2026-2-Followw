import { semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import {
    evaluationsQueryOptions,
    markEvaluationAnswered,
    questionnaireQueryOptions
} from '@followw/core/queries/institutional-evaluations.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, notFound, redirect, rootRouteId } from '@tanstack/react-router';
import { CircleCheck } from 'lucide-react';
import { useEffect } from 'react';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { ErrorCard, ErrorState } from '#/components/ErrorState';
import { EvaluationForm } from '#/components/institutional-evaluation/EvaluationForm';
import { EvaluationHeader } from '#/components/institutional-evaluation/EvaluationHeader';
import { PendingPage } from '#/components/PendingPage';
import { buttonVariants } from '#/components/ui/button';
import { Card } from '#/components/ui/card';
import { requireUser } from '#/lib/require-user';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/avaliacao-institucional_/$id')({
    ssr: false,
    params: {
        parse: ({ id }) => {
            const evaluationId = /^\d+$/.test(id) ? Number(id) : 0;
            if (!Number.isSafeInteger(evaluationId) || evaluationId <= 0)
                throw notFound({ routeId: rootRouteId });
            return { id: evaluationId };
        },
        stringify: ({ id }) => ({ id: String(id) })
    },
    loader: async ({ context: { queryClient }, location, params: { id } }) => {
        await requireUser(queryClient, location.href);
        await loadQuery(queryClient, questionnaireQueryOptions(id)).catch((error: unknown) => {
            if (error instanceof ApiError && error.isUnauthorized)
                throw redirect({ to: '/login', search: { returnTo: location.href } });
        });
    },
    head: () => ({ meta: [{ title: 'Questionário da avaliação | Followw' }] }),
    staticData: { header: EvaluationHeader, hideNavigation: true },
    errorComponent: ErrorState,
    component: QuestionnairePage
});

function QuestionnairePage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { id } = Route.useParams();
    const queryClient = useQueryClient();
    const questionnaire = useQuery({ ...questionnaireQueryOptions(id), enabled: Boolean(user) });

    const classrooms = useQuery({
        ...semesterClassroomsQueryOptions(questionnaire.data?.evaluation.semester ?? ''),
        enabled: Boolean(user && questionnaire.data)
    });

    const answered = questionnaire.error instanceof ApiError && questionnaire.error.isConflict;
    const unavailable = questionnaire.error instanceof ApiError && questionnaire.error.isNotFound;
    // o cache da lista dizia que faltava responder: corrige sem nova consulta
    useEffect(() => {
        if (answered) markEvaluationAnswered(queryClient, id);
    }, [answered, queryClient, id]);
    // avaliação fechada: a lista em cache fica desatualizada e é relida na próxima abertura
    useEffect(() => {
        if (unavailable)
            void queryClient.invalidateQueries({ queryKey: evaluationsQueryOptions.queryKey });
    }, [unavailable, queryClient]);

    if (!user) return <LoginRedirect />;
    if (questionnaire.isPending) return <PendingPage />;
    const backToList = (
        <Link
            to="/avaliacao-institucional"
            search={{ view: 'list' }}
            className={buttonVariants({ variant: 'outline' })}
        >
            Voltar às avaliações
        </Link>
    );
    if (answered) {
        return (
            <section className="mx-auto flex min-h-96 max-w-3xl flex-col items-center justify-center gap-4 text-center">
                <CircleCheck className="size-24 text-primary" aria-hidden="true" />
                <p className="text-lg font-semibold">Esta avaliação já foi respondida.</p>
                {backToList}
            </section>
        );
    }
    if (unavailable) {
        return (
            <Card className="mx-auto max-w-3xl items-start gap-3 p-5">
                <p className="text-sm">Esta avaliação já não está disponível para preenchimento.</p>
                {backToList}
            </Card>
        );
    }
    if (!questionnaire.data) {
        return (
            <ErrorCard
                className="mx-auto max-w-3xl"
                message="Não foi possível carregar o questionário."
                onRetry={() => void questionnaire.refetch()}
            />
        );
    }
    return (
        <EvaluationForm
            key={id}
            questionnaire={questionnaire.data}
            classrooms={classrooms.data}
            onCheck={async () => (await questionnaire.refetch()).isSuccess}
        />
    );
}
