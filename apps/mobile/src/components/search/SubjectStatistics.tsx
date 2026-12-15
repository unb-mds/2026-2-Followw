import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { meQueryOptions } from '@followw/core/queries/me.ts';
import { subjectStatisticsQueryOptions } from '@followw/core/queries/subject-statistics.ts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { LoadingSkeleton, repeat } from '@/components/LoadingSkeleton';
import { StatisticsChart } from '@/components/StatisticsChart';
import { StatisticsChartSkeleton } from '@/components/StatisticsChartSkeleton';
import { TabFilter } from '@/components/TabFilter';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';

export function SubjectStatistics({
    code,
    classroom
}: {
    code: string;
    classroom: SubjectClassroom;
}) {
    const router = useRouter();
    const { data: user } = useQuery(meQueryOptions);
    const query = useQuery({
        ...subjectStatisticsQueryOptions(code, classroom),
        enabled: Boolean(user)
    });
    const [selected, setSelected] = useState('overall');
    const data = user ? query.data : undefined;
    const options = data
        ? [
              ...(data.overall.classrooms > 0 ? ['overall'] : []),
              ...data.semesters.flatMap(({ semester }) => (semester ? [semester] : []))
          ]
        : [];
    const active = options.includes(selected) ? selected : (options[0] ?? 'overall');
    const period =
        active === 'overall' ? data?.overall : data?.semesters.find((s) => s.semester === active);

    return (
        <View className="gap-3 rounded-xl border border-border p-4">
            <Text className="text-sm font-semibold">Estatísticas anteriores</Text>
            {user === null && (
                <Text className="text-sm text-muted-foreground">
                    <Text
                        role="link"
                        className="text-sm font-bold text-primary"
                        onPress={() => router.push('/login')}
                    >
                        Faça login
                    </Text>{' '}
                    para ver as estatísticas anteriores.
                </Text>
            )}
            {user !== null && query.isPending && (
                <LoadingSkeleton label="Carregando estatísticas…">
                    <View className="flex-row gap-2">
                        {repeat(3, () => (
                            <Skeleton className="h-8 w-24 rounded-full" />
                        ))}
                    </View>
                    <StatisticsChartSkeleton />
                </LoadingSkeleton>
            )}
            {query.isError && (
                <View className="items-start gap-2">
                    <Text role="alert" className="text-sm text-muted-foreground">
                        Não foi possível carregar as estatísticas.
                    </Text>
                    <Button variant="outline" size="sm" onPress={() => void query.refetch()}>
                        <Text>Tentar novamente</Text>
                    </Button>
                </View>
            )}
            {data && !data.semesters.length && (
                <Text className="text-sm text-muted-foreground">
                    Não há estatísticas de semestres anteriores para esta matéria com os mesmos
                    docentes.
                </Text>
            )}
            {data && options.length > 0 && (
                <>
                    <TabFilter
                        label="Período das estatísticas"
                        value={active}
                        options={options}
                        labels={{ overall: 'Média geral' }}
                        onChange={setSelected}
                    />
                    {period && (
                        <StatisticsChart
                            data={period.shares}
                            label={`Situação dos discentes · ${period.semester ?? 'Média geral'}`}
                            subtitle={
                                period.classrooms > 1
                                    ? `Média de ${period.classrooms} turmas`
                                    : undefined
                            }
                        />
                    )}
                </>
            )}
        </View>
    );
}
