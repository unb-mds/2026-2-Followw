import { semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import {
    evaluationsQueryOptions,
    markEvaluationAnswered,
    questionnaireQueryOptions
} from '@followw/core/queries/institutional-evaluations.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { type ScrollViewInstance, View } from 'react-native';

import { LoginRedirect } from '@/components/auth/LoginRedirect';
import { ErrorCard } from '@/components/ErrorState';
import { BackHeader } from '@/components/HeaderBar';
import { EvaluationForm } from '@/components/institutional-evaluation/EvaluationForm';
import { CardSkeleton, LoadingSkeleton } from '@/components/LoadingSkeleton';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

export default function QuestionnaireScreen() {
    const params = useLocalSearchParams<{ id: string }>();
    const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
    if (!Number.isSafeInteger(id) || id <= 0) return <NotFoundPage />;
    return <Questionnaire id={id} />;
}

function Questionnaire({ id }: { id: number }) {
    const router = useRouter();
    const queryClient = useQueryClient();
    const scroll = useRef<ScrollViewInstance>(null);
    const [progress, setProgress] = useState<number | null>(null);
    const me = useQuery(meQueryOptions);
    const user = me.data;
    const evaluations = useQuery({ ...evaluationsQueryOptions, enabled: false });
    const knownAnswered =
        evaluations.data?.some((evaluation) => evaluation.sigaa_id === id && evaluation.answered) ??
        false;
    const questionnaire = useQuery({
        ...questionnaireQueryOptions(id),
        enabled: Boolean(user) && !knownAnswered
    });
    const classrooms = useQuery({
        ...semesterClassroomsQueryOptions(questionnaire.data?.evaluation.semester ?? ''),
        enabled: Boolean(user && questionnaire.data) && !knownAnswered
    });

    const conflict = questionnaire.error instanceof ApiError && questionnaire.error.isConflict;
    const answered = knownAnswered || conflict;
    const unavailable = questionnaire.error instanceof ApiError && questionnaire.error.isNotFound;
    // o cache da lista dizia que faltava responder: corrige sem nova consulta
    useEffect(() => {
        if (conflict) markEvaluationAnswered(queryClient, id);
    }, [conflict, queryClient, id]);
    // avaliação fechada: a lista em cache fica desatualizada e é relida na próxima abertura
    useEffect(() => {
        if (unavailable)
            void queryClient.invalidateQueries({ queryKey: evaluationsQueryOptions.queryKey });
    }, [unavailable, queryClient]);

    if (me.isSuccess && !user) return <LoginRedirect />;
    if (questionnaire.error instanceof ApiError && questionnaire.error.isUnauthorized)
        return <LoginRedirect />;

    const backToHome = (
        <Button variant="outline" onPress={() => router.replace('/')}>
            <Text>Voltar ao início</Text>
        </Button>
    );

    let content: React.ReactNode;
    if (answered) {
        content = (
            <View className="min-h-96 items-center justify-center gap-4">
                <Icon as={CircleCheck} className="size-24 text-primary" />
                <Text className="text-center text-lg font-semibold">
                    Esta avaliação já foi respondida.
                </Text>
                {backToHome}
            </View>
        );
    } else if (me.isPending || questionnaire.isPending) {
        content = (
            <LoadingSkeleton label="Carregando questionário…">
                <CardSkeleton />
            </LoadingSkeleton>
        );
    } else if (unavailable) {
        content = (
            <Card className="items-start gap-3 p-5">
                <Text className="text-sm">
                    Esta avaliação já não está disponível para preenchimento.
                </Text>
                {backToHome}
            </Card>
        );
    } else if (!questionnaire.data) {
        content = (
            <ErrorCard
                message="Não foi possível carregar o questionário."
                onRetry={() => void questionnaire.refetch()}
            />
        );
    } else {
        content = (
            <EvaluationForm
                key={id}
                questionnaire={questionnaire.data}
                classrooms={classrooms.data}
                onCheck={async () => (await questionnaire.refetch()).isSuccess}
                onProgress={setProgress}
                onScrollToTop={() => scroll.current?.scrollTo({ y: 0 })}
            />
        );
    }

    return (
        <Screen
            ref={scroll}
            fullscreen
            header={<BackHeader to="/" title="Avaliação institucional" progress={progress} />}
        >
            {content}
        </Screen>
    );
}
