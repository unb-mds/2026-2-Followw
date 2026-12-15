import {
    allClassroomsQueryOptions,
    classroomTeachingPlanQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { LoginRedirect } from '@/components/auth/LoginRedirect';
import { ClassroomTeachingPlan } from '@/components/classroom/ClassroomTeachingPlan';
import { ErrorCard, SIGAA_DOWN_MESSAGE } from '@/components/ErrorState';
import { BackHeader } from '@/components/HeaderBar';
import { LoadingText } from '@/components/LoadingText';
import { NotFoundPage } from '@/components/NotFoundPage';
import { QueryState } from '@/components/QueryState';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/ui/text';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

export default function TeachingPlanScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();
    const queryClient = useQueryClient();
    const me = useQuery(meQueryOptions);
    const classrooms = useQuery({ ...allClassroomsQueryOptions, enabled: Boolean(me.data) });
    const classroom = classrooms.data?.find((item) => item.id === id);
    const plan = useQuery({
        ...classroomTeachingPlanQueryOptions(id),
        enabled: Boolean(classroom) && classroom?.has_teaching_plan !== false
    });
    const noPlan =
        Boolean(classroom) &&
        (classroom?.has_teaching_plan === false || (plan.isSuccess && !plan.data));

    useEffect(() => {
        if (!noPlan) return;
        // a turma passa a constar sem plano e o link some
        void queryClient.invalidateQueries({ queryKey: allClassroomsQueryOptions.queryKey });
        router.replace({ pathname: '/turmas/[id]', params: { id } });
    }, [noPlan, queryClient, router, id]);

    if (me.isSuccess && !me.data) return <LoginRedirect />;
    if (classrooms.isSuccess && !classroom) return <NotFoundPage />;

    return (
        <Screen
            fullscreen
            header={
                <BackHeader
                    to={{ pathname: '/turmas/[id]', params: { id } }}
                    title="Plano de ensino"
                    ariaLabel="Voltar à turma"
                />
            }
            onRefreshData={(client) => refreshQuery(client, classroomTeachingPlanQueryOptions(id))}
        >
            <View className="gap-12">
                {classrooms.isLoadingError ? (
                    <ErrorCard
                        message={SIGAA_DOWN_MESSAGE}
                        onRetry={() => void classrooms.refetch()}
                    />
                ) : !classroom ? (
                    <LoadingText className="py-12">Carregando plano de ensino…</LoadingText>
                ) : (
                    <>
                        <View className="gap-3">
                            <Text
                                role="heading"
                                aria-level={2}
                                className="text-3xl font-bold tracking-tight"
                            >
                                {classroom.subject.name}
                            </Text>
                            <Text className="text-sm text-muted-foreground">
                                <Text className="text-sm font-semibold text-primary">
                                    {classroom.subject.code}
                                </Text>
                                {` · Turma ${classroom.number} · ${classroom.semester}`}
                            </Text>
                        </View>
                        <QueryState
                            query={plan}
                            loading="Carregando plano de ensino…"
                            error="Não foi possível carregar o plano de ensino."
                            stale="Não foi possível atualizar o plano de ensino."
                        >
                            {(data) => data && <ClassroomTeachingPlan plan={data} />}
                        </QueryState>
                    </>
                )}
            </View>
        </Screen>
    );
}
