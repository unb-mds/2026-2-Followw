import type { SubjectClassroom } from '@followw/core/queries/subjects.ts';

import { subjectStatisticsQueryOptions } from '@followw/core/queries/subject-statistics.ts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useState } from 'react';

import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { StatisticsChartSkeleton } from '#/components/StatisticsChartSkeleton';
import { TabFilter } from '#/components/TabFilter';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';
import { repeat } from '#/lib/repeat';
import { meQueryOptions } from '#/queries/me';

const StatisticsChart = lazy(() =>
    import('#/components/StatisticsChart').then((module) => ({ default: module.StatisticsChart }))
);

export function SubjectStatistics({
    code,
    classroom
}: {
    code: string;
    classroom: SubjectClassroom;
}) {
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
        <section
            className="flex flex-col gap-3 rounded-xl border p-4"
            aria-label="Estatísticas anteriores"
        >
            <h3 className="text-sm font-semibold">Estatísticas anteriores</h3>
            {user === null ? (
                <p className="text-sm text-muted-foreground">
                    <Link className="font-bold text-primary hover:underline" to="/login">
                        Faça login
                    </Link>{' '}
                    para ver as estatísticas anteriores.
                </p>
            ) : null}
            {user !== null && query.isPending ? (
                <LoadingSkeleton label="Carregando estatísticas...">
                    <div className="flex gap-2">
                        {repeat(3, () => (
                            <Skeleton className="h-8 w-24 rounded-full" />
                        ))}
                    </div>
                    <StatisticsChartSkeleton />
                </LoadingSkeleton>
            ) : null}
            {query.isError ? (
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm text-muted-foreground" role="alert">
                        Não foi possível carregar as estatísticas.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
                        Tentar novamente
                    </Button>
                </div>
            ) : null}
            {data && !data.semesters.length ? (
                <p className="text-sm text-muted-foreground">
                    Não há estatísticas de semestres anteriores para esta matéria com os mesmos
                    docentes.
                </p>
            ) : null}
            {data && data.semesters.length > 0 ? (
                <>
                    <TabFilter
                        label="Período das estatísticas"
                        value={active}
                        options={options}
                        labels={{ overall: 'Média geral' }}
                        onChange={setSelected}
                    />
                    {period ? (
                        <Suspense
                            fallback={
                                <LoadingSkeleton label="Carregando gráfico...">
                                    <StatisticsChartSkeleton />
                                </LoadingSkeleton>
                            }
                        >
                            <StatisticsChart
                                data={period.shares}
                                label={`Situação dos discentes · ${period.semester ?? 'Média geral'}`}
                                subtitle={
                                    period.classrooms > 1
                                        ? `Média de ${period.classrooms} turmas`
                                        : undefined
                                }
                            />
                        </Suspense>
                    ) : null}
                </>
            ) : null}
        </section>
    );
}
