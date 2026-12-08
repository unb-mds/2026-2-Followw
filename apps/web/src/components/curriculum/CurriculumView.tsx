import type { CurriculumModel } from '@followw/core/lib/curriculum/types.ts';
import type { UseQueryResult } from '@tanstack/react-query';

import {
    academicState,
    initialMobilePeriod,
    normalizeCurriculum
} from '@followw/core/lib/curriculum/model.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQuery } from '@tanstack/react-query';
import { Download, LoaderCircle } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DesktopDiagram, MobileDiagram } from '#/components/curriculum/Diagram';
import { LoadingText } from '#/components/LoadingText';
import { QueryState } from '#/components/QueryState';
import { Button } from '#/components/ui/button';
import { saveFile } from '#/lib/download';

function CurriculumNotices({
    matrix,
    history,
    model,
    loggedIn,
    ownCourse,
    currentPeriod,
    selected
}: {
    matrix: UseQueryResult<unknown, unknown>;
    history: UseQueryResult<unknown, unknown>;
    model: CurriculumModel | null;
    loggedIn: boolean;
    ownCourse: boolean;
    currentPeriod: number | null;
    selected?: string;
}) {
    const matrixError =
        matrix.error instanceof ApiError && matrix.error.isNotFound
            ? 'Nenhuma matriz disponível para este curso e semestre de ingresso.'
            : 'Não foi possível carregar a matriz curricular.';

    return (
        <div className="flex max-h-64 shrink-0 flex-col gap-2 overflow-y-auto px-4 pb-3 text-sm empty:hidden lg:px-6">
            <QueryState
                query={matrix}
                loading="Carregando matriz..."
                error={matrixError}
                stale="Não foi possível atualizar a matriz. Exibindo os dados salvos."
            />
            {model && loggedIn && (
                <QueryState
                    query={history}
                    loading="Carregando histórico; estados acadêmicos ainda indisponíveis..."
                    error="Histórico indisponível. Os estados acadêmicos não puderam ser determinados."
                    stale="Não foi possível atualizar o histórico. Exibindo os estados salvos."
                />
            )}
            {model && ownCourse && currentPeriod === null && (
                <output>Período atual indisponível; atrasos não foram calculados.</output>
            )}
            {model && selected && !model.byCode.has(selected) && (
                <output>
                    A matéria {selected} não pertence aos períodos exibidos desta matriz.
                </output>
            )}
            {model && model.subjects.length === 0 && (
                <p>Nenhuma disciplina nos períodos regulares desta matriz.</p>
            )}
        </div>
    );
}

function CurriculumDiagram({
    courseId,
    entrySemester,
    model,
    selected,
    state,
    initialPeriod,
    desktop
}: {
    courseId: number;
    entrySemester: string;
    model: CurriculumModel;
    selected?: string;
    state?: ReturnType<typeof academicState>;
    initialPeriod: number;
    desktop: boolean | null;
}) {
    if (desktop === null) return <LoadingText className="p-4">Preparando fluxo...</LoadingText>;
    if (desktop) return <DesktopDiagram model={model} selected={selected} state={state} />;
    return (
        <MobileDiagram
            key={`${courseId}:${entrySemester}:${selected}:${initialPeriod}`}
            model={model}
            selected={selected}
            state={state}
            initialPeriod={initialPeriod}
        />
    );
}

export function CurriculumView({
    courseId,
    courseName,
    entrySemester,
    matrixId,
    currentPeriod,
    selected,
    ownCourse,
    loggedIn,
    desktop,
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
    // nulo até medir a tela, para o SSR não escolher um diagrama
    desktop: boolean | null;
    renderSummary?: (download: React.ReactNode) => React.ReactNode;
}) {
    const matrix = useQuery(curriculumQueryOptions(courseId, entrySemester, matrixId));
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
    const ready = model && model.subjects.length > 0 && initialPeriod !== null;

    async function download() {
        if (!model || !matrix.data || downloading) return;
        setDownloading(true);
        setDownloadError(false);
        try {
            const { createCurriculumPng } = await import('#/lib/curriculum/export');
            const blob = await createCurriculumPng({
                model,
                name: courseName,
                matrix: `Matriz ${matrix.data.code} · ${matrix.data.valid_from}`,
                state
            });
            saveFile(blob, `fluxograma-${courseId}-${entrySemester}.png`);
        } catch {
            setDownloadError(true);
        } finally {
            setDownloading(false);
        }
    }

    const downloadButton = model && model.subjects.length > 0 && (
        <Button
            variant="outline"
            size="sm"
            className="h-7 rounded-full border-input bg-transparent px-2.5 text-muted-foreground dark:bg-input/30 dark:hover:bg-input/50"
            aria-label="Baixar fluxograma"
            aria-busy={downloading}
            disabled={downloading}
            onClick={download}
        >
            {downloading ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
                <Download aria-hidden="true" />
            )}
        </Button>
    );

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            {renderSummary ? renderSummary(downloadButton) : downloadButton}
            <CurriculumNotices
                matrix={matrix}
                history={history}
                model={model}
                loggedIn={loggedIn}
                ownCourse={ownCourse}
                currentPeriod={currentPeriod}
                selected={selected}
            />
            {downloadError && (
                <output className="px-4 pb-3 text-sm text-destructive lg:px-6">
                    Não foi possível baixar o fluxograma. Tente novamente.
                </output>
            )}
            {ready && (
                <CurriculumDiagram
                    courseId={courseId}
                    entrySemester={entrySemester}
                    model={model}
                    selected={selected}
                    state={state}
                    initialPeriod={initialPeriod}
                    desktop={desktop}
                />
            )}
        </div>
    );
}
