import { formatClassroomDate } from '@followw/core/lib/classroom-details.ts';
import { availableEvaluations } from '@followw/core/lib/institutional-evaluation.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { useQuery } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { ChevronRight, ClipboardList } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { LoginRedirect } from '@/components/auth/LoginRedirect';
import { ErrorCard } from '@/components/ErrorState';
import { BackHeader } from '@/components/HeaderBar';
import { CardSkeleton, LoadingSkeleton } from '@/components/LoadingSkeleton';
import { Screen } from '@/components/Screen';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

export default function EvaluationsScreen() {
    const router = useRouter();
    const me = useQuery(meQueryOptions);
    const user = me.data;
    const evaluations = useQuery({ ...evaluationsQueryOptions, enabled: Boolean(user) });
    const available = availableEvaluations(evaluations.data ?? [], nowInBrasilia().date);

    if (me.isSuccess && !user) return <LoginRedirect />;
    const failure: unknown = evaluations.error;
    if (failure instanceof ApiError && failure.isUnauthorized) return <LoginRedirect />;
    // com uma só avaliação aberta, vai direto ao questionário
    if (available.length === 1)
        return (
            <Redirect
                href={{
                    pathname: '/avaliacao-institucional/[id]',
                    params: { id: available[0].sigaa_id }
                }}
            />
        );

    return (
        <Screen
            fullscreen
            header={<BackHeader to="/" title="Avaliação institucional" />}
            onRefreshData={(queryClient) => refreshQuery(queryClient, evaluationsQueryOptions)}
        >
            <View accessibilityLabel="Avaliações disponíveis" className="gap-3">
                {me.isLoadingError ? (
                    <ErrorCard
                        message="Não foi possível carregar as avaliações."
                        onRetry={() => void me.refetch()}
                    />
                ) : (me.isPending || evaluations.isPending) && !evaluations.isError ? (
                    <LoadingSkeleton label="Carregando avaliações…">
                        <CardSkeleton />
                    </LoadingSkeleton>
                ) : null}
                {evaluations.isError && !evaluations.data && (
                    <ErrorCard
                        message="Não foi possível carregar as avaliações."
                        onRetry={() => void evaluations.refetch()}
                    />
                )}
                {evaluations.data && available.length === 0 && (
                    <Card className="p-5">
                        <Text className="text-sm text-muted-foreground">
                            Nenhuma avaliação disponível no SIGAA no momento.
                        </Text>
                    </Card>
                )}
                {available.map((evaluation) => (
                    <Card key={evaluation.sigaa_id} className="p-0">
                        <Pressable
                            accessibilityRole="link"
                            className="flex-row items-center gap-4 p-4 active:bg-muted"
                            onPress={() =>
                                router.push({
                                    pathname: '/avaliacao-institucional/[id]',
                                    params: { id: evaluation.sigaa_id }
                                })
                            }
                        >
                            <Icon as={ClipboardList} className="size-5 shrink-0 text-primary" />
                            <View className="min-w-0 flex-1 gap-1">
                                <Text className="font-medium">{evaluation.title}</Text>
                                <Text className="text-sm font-normal text-muted-foreground tabular-nums">
                                    {evaluation.semester} · Até{' '}
                                    {formatClassroomDate(evaluation.response_ends_on)}
                                </Text>
                            </View>
                            <Icon
                                as={ChevronRight}
                                className="size-4 shrink-0 text-muted-foreground"
                            />
                        </Pressable>
                    </Card>
                ))}
            </View>
        </Screen>
    );
}
