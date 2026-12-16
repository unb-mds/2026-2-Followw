import type { PublicCourse } from '@followw/core/queries/courses.ts';
import type { CurriculumOption } from '@followw/core/queries/curriculum.ts';

import { normalizeCurriculum } from '@followw/core/lib/curriculum/model.ts';
import { estimatedProgress } from '@followw/core/lib/curriculum/progress.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { hoursLabel, titleCase } from '@followw/core/lib/profile.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions, shiftLabels } from '@followw/core/queries/curriculum.ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChartPie, Clock3, GraduationCap, Layers } from 'lucide-react';
import { useMemo } from 'react';

import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';

export interface CourseSummaryProps {
    course: Pick<PublicCourse, 'id' | 'name' | 'shift'>;
    entrySemester?: string | null;
    matrixId?: number;
    onMatrixChange?: (matrixId: number) => void;
    // estima a integralização com as matérias concluídas do aluno
    selectOnly?: boolean;
    estimate?: boolean;
    download?: React.ReactNode;
}

/** Erros e carregamento ficam com a página; aqui só o que já estiver em cache. */
export function CourseSummary({
    course,
    entrySemester,
    matrixId,
    onMatrixChange,
    selectOnly,
    estimate,
    download
}: CourseSummaryProps) {
    const matrix = useQuery({
        ...curriculumQueryOptions(course.id, entrySemester, matrixId),
        placeholderData: keepPreviousData
    });
    const curriculum = selectOnly ? undefined : matrix.data;
    const completed = useQuery({
        ...completedSubjectsQueryOptions,
        enabled: Boolean(estimate && curriculum)
    });
    const progress = useMemo(
        () => (curriculum && completed.data ? estimatedProgress(curriculum, completed.data) : null),
        [curriculum, completed.data]
    );
    const shift = (curriculum?.shift && shiftLabels[curriculum.shift]) || course.shift;
    const flow = useMemo(() => (curriculum ? normalizeCurriculum(curriculum) : null), [curriculum]);
    const meta = curriculum && `Matriz ${curriculum.valid_from}`;
    const options = matrix.data?.alternatives ?? [];

    return (
        <section aria-label="Informações do curso">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-medium text-muted-foreground">
                <h2 className="min-w-0 basis-full text-xl leading-tight font-semibold tracking-tight text-balance break-words text-foreground sm:basis-auto">
                    {curriculum ? matrixName(curriculum, course.name) : course.name}
                    {curriculum?.track && ` · ${titleCase(curriculum.track)}`}
                </h2>
                <div className="flex items-center gap-2">
                    {onMatrixChange && options.length > (selectOnly ? 0 : 1) ? (
                        <MatrixSelect
                            courseName={course.name}
                            options={options}
                            value={matrixId ?? curriculum?.sigaa_id ?? null}
                            onChange={onMatrixChange}
                        />
                    ) : (
                        <span>{meta}</span>
                    )}
                    {download}
                </div>
            </div>
            <ul className="mt-4 flex flex-col gap-2 text-sm leading-5 text-muted-foreground lg:flex-row lg:flex-wrap lg:gap-x-6">
                <SummaryItem icon={Clock3}>
                    <span className="font-medium text-primary">
                        {[shift ? titleCase(shift) : 'Turno não informado', curriculum?.modality]
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                </SummaryItem>
                {curriculum?.degree && (
                    <SummaryItem icon={GraduationCap}>{titleCase(curriculum.degree)}</SummaryItem>
                )}
                {curriculum && flow && (
                    <SummaryItem icon={Layers}>
                        {[
                            plural(flow.periods.length, 'semestre', 'semestres'),
                            plural(
                                flow.subjects.length,
                                'matéria obrigatória',
                                'matérias obrigatórias'
                            )
                        ].join(' · ')}
                    </SummaryItem>
                )}
                {estimate && curriculum && !matrix.isPlaceholderData && (
                    <SummaryItem icon={ChartPie}>
                        <ProgressSummary completed={completed} progress={progress} />
                    </SummaryItem>
                )}
            </ul>
        </section>
    );
}

function matrixName(option: CurriculumOption, fallback: string) {
    return option.matrix.match(/^(.+?)\/\S+ - /)?.[1] ?? fallback;
}

function MatrixSelect({
    courseName,
    options,
    value,
    onChange
}: {
    courseName: string;
    options: CurriculumOption[];
    value: number | null;
    onChange: (value: number) => void;
}) {
    const groups = new Map<string, CurriculumOption[]>();
    for (const option of options) {
        const name = titleCase(matrixName(option, courseName));
        const shift = option.shift ? shiftLabels[option.shift] : 'Turno não informado';
        const key = `${name} · ${shift}`;
        const group = groups.get(key);
        if (group) group.push(option);
        else groups.set(key, [option]);
    }
    return (
        <Select value={value} onValueChange={(id) => id && onChange(id)}>
            <SelectTrigger
                className="border-input data-[size=sm]:h-7 data-[size=sm]:rounded-full"
                size="sm"
                aria-label="Escolher matriz curricular"
            >
                <SelectValue>
                    {(id) => {
                        const option = options.find(({ sigaa_id }) => sigaa_id === id);
                        return option ? `Matriz ${option.valid_from}` : 'Escolher matriz';
                    }}
                </SelectValue>
            </SelectTrigger>
            <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="w-80 max-w-(--available-width) min-w-0 p-1.5"
            >
                {[...groups].map(([name, matrices]) => (
                    <SelectGroup key={name}>
                        <SelectLabel className="px-2 pt-2">{name}</SelectLabel>
                        {matrices.toReversed().map((option) => (
                            <SelectItem
                                key={option.sigaa_id}
                                value={option.sigaa_id}
                                className="py-2 pl-2 [&>span:first-child]:min-w-0 [&>span:first-child]:shrink"
                            >
                                <span className="wrap-anywhere whitespace-normal">
                                    {option.code} – {option.valid_from}
                                    {option.track && ` · ${titleCase(option.track)}`}
                                    {!option.active && ' · Inativa'}
                                </span>
                            </SelectItem>
                        ))}
                    </SelectGroup>
                ))}
            </SelectContent>
        </Select>
    );
}

function ProgressSummary({
    completed,
    progress
}: {
    completed: { data?: unknown; isError: boolean };
    progress: ReturnType<typeof estimatedProgress>;
}) {
    if (!completed.data) {
        return completed.isError
            ? 'Histórico indisponível para estimar a integralização.'
            : 'Calculando integralização…';
    }
    if (!progress) return 'Carga horária da matriz indisponível para estimar a integralização.';
    const percent = progress.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return `Integralização estimada: ${hoursLabel(progress.completed)} de ${hoursLabel(progress.total)} (${percent}%)`;
}

function SummaryItem({
    icon: Icon,
    children
}: {
    icon: React.FC<{ className?: string }>;
    children: React.ReactNode;
}) {
    return (
        <li className="flex items-start gap-2">
            <Icon className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0">{children}</span>
        </li>
    );
}
