import {
    academicState,
    initialMobilePeriod,
    normalizeCurriculum
} from '@followw/core/lib/curriculum/model.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import { useQuery } from '@tanstack/react-query';
import { Download, LoaderCircle } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { CurriculumImageExport } from '@/components/curriculum/CurriculumImage';
import { Diagram } from '@/components/curriculum/Diagram';
import { QueryState } from '@/components/QueryState';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Spin } from '@/lib/motion';
import { usePullToRefresh } from '@/lib/pull-to-refresh';

export function CurriculumView({
    courseId,
    courseName,
    entrySemester,
    matrixId,
    currentPeriod,
    selected,
    ownCourse,
    loggedIn,
    header,
    renderSummary
}: {
    courseId: number;
    courseName: string;
    entrySemester: string;
    matrixId?: number;
    currentPeriod: number | null;
    selected?: string;
    ownCourse: boolean;
    loggedIn: boolean;
    header: React.ReactNode;
    renderSummary?: (download: React.ReactNode) => React.ReactNode;
}) {
    const options = curriculumQueryOptions(courseId, entrySemester, matrixId);
    const matrix = useQuery(options);
    const history = useQuery({ ...allClassroomsQueryOptions, enabled: loggedIn });
    const completed = useQuery({ ...completedSubjectsQueryOptions, enabled: loggedIn });
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState(false);
    const state = useMemo(
        () => (loggedIn ? academicState(history.data, currentPeriod, completed.data) : undefined),
        [history.data, currentPeriod, completed.data, loggedIn]
    );
    const model = useMemo(
        () => (matrix.data ? normalizeCurriculum(matrix.data) : null),
        [matrix.data]
    );
    const initialPeriod = model
        ? initialMobilePeriod(model.periods, ownCourse, currentPeriod)
        : null;
    const refreshControl = usePullToRefresh((queryClient) => refreshQuery(queryClient, options));

    const downloadButton = model && model.subjects.length > 0 && (
        <Button
            variant="outline"
            size="sm"
            className="h-7 rounded-full px-2.5"
            accessibilityLabel="Baixar fluxograma"
            accessibilityState={{ busy: downloading }}
            disabled={downloading}
            onPress={() => {
                setDownloadError(false);
                setDownloading(true);
            }}
        >
            {downloading ? (
                <Spin active>
                    <Icon as={LoaderCircle} className="size-3.5 text-muted-foreground" />
                </Spin>
            ) : (
                <Icon as={Download} className="size-3.5 text-muted-foreground" />
            )}
        </Button>
    );

    const summary = renderSummary ? renderSummary(downloadButton) : downloadButton;

    const notices = (
        <>
            <QueryState
                query={matrix}
                loading="Carregando matriz…"
                error={
                    matrix.error instanceof ApiError && matrix.error.isNotFound
                        ? 'Nenhuma matriz disponível para este curso e semestre de ingresso.'
                        : 'Não foi possível carregar a matriz curricular.'
                }
                stale="Não foi possível atualizar a matriz. Exibindo os dados salvos."
            />
            {model && loggedIn && (
                <QueryState
                    query={history}
                    loading="Carregando histórico; estados acadêmicos ainda indisponíveis…"
                    error="Histórico indisponível. Os estados acadêmicos não puderam ser determinados."
                    stale="Não foi possível atualizar o histórico. Exibindo os estados salvos."
                />
            )}
            {model && ownCourse && currentPeriod === null && (
                <Text className="text-sm">
                    Período atual indisponível; atrasos não foram calculados.
                </Text>
            )}
            {model && selected && !model.byCode.has(selected) && (
                <Text className="text-sm">
                    A matéria {selected} não pertence aos períodos exibidos desta matriz.
                </Text>
            )}
            {model && model.subjects.length === 0 && (
                <Text className="text-sm">
                    Nenhuma disciplina nos períodos regulares desta matriz.
                </Text>
            )}
            {downloadError && (
                <Text role="alert" className="text-sm text-destructive">
                    Não foi possível baixar o fluxograma. Tente novamente.
                </Text>
            )}
            {downloading && model && matrix.data && (
                <CurriculumImageExport
                    model={model}
                    name={matrix.data.track ? `${courseName} · ${matrix.data.track}` : courseName}
                    matrix={`Matriz ${matrix.data.code} · ${matrix.data.valid_from}`}
                    state={state}
                    onDone={(failed) => {
                        setDownloading(false);
                        setDownloadError(failed);
                    }}
                />
            )}
        </>
    );

    if (!model || model.subjects.length === 0 || initialPeriod === null)
        return (
            <Screen
                fullscreen
                header={header}
                onRefreshData={(queryClient) => refreshQuery(queryClient, options)}
            >
                {summary}
                <View className="gap-2">{notices}</View>
            </Screen>
        );
    return (
        <Diagram
            // semestre inicial vale por matriz/seleção
            key={`${courseId}:${entrySemester}:${matrixId ?? ''}:${selected}:${initialPeriod}`}
            model={model}
            selected={selected}
            state={state}
            initialPeriod={initialPeriod}
            refreshControl={refreshControl}
            header={header}
            summary={summary}
            notices={notices}
        />
    );
}
