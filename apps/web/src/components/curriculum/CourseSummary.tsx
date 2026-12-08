import type { PublicCourse } from '@followw/core/queries/courses.ts';
import type { CurriculumOption } from '@followw/core/queries/curriculum.ts';

import { normalizeCurriculum } from '@followw/core/lib/curriculum/model.ts';
import { estimatedProgress } from '@followw/core/lib/curriculum/progress.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { hoursLabel, titleCase, unitLabel } from '@followw/core/lib/profile.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import { curriculumQueryOptions, shiftLabels } from '@followw/core/queries/curriculum.ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Building2, ChartPie, Clock3, GraduationCap, Layers } from 'lucide-react';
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
    estimate?: boolean;
}

/** Erros e carregamento ficam com a página; aqui só o que já estiver em cache. */
export function CourseSummary({
    course,
    entrySemester,
    matrixId,
    onMatrixChange,
    estimate
}: CourseSummaryProps) {
    const listed = useQuery(courseQueryOptions(course.id));
    const matrix = useQuery({
        ...curriculumQueryOptions(course.id, entrySemester, matrixId),
        placeholderData: keepPreviousData
    });
    const unit = listed.data?.unit;
    const curriculum = matrix.data;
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
    const meta = curriculum && `Matriz ${curriculum.code} - ${curriculum.valid_from}`;
    const options = curriculum?.alternatives ?? [];

    return (
        <section aria-label="Informações do curso">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground">
                {unit?.code && <span className="font-semibold text-primary">{unit.code}</span>}
                {unit?.code && meta && ' · '}
                {curriculum && onMatrixChange && options.length > 1 ? (
                    <MatrixSelect
                        courseName={course.name}
                        options={options}
                        value={matrixId ?? curriculum.sigaa_id}
                        onChange={onMatrixChange}
                    />
                ) : (
                    <span>{meta}</span>
                )}
                {curriculum?.active === false && (
                    <span className="font-semibold text-warning">Matriz inativa</span>
                )}
            </div>
            <h2 className="mt-1 text-xl leading-tight font-semibold tracking-tight text-balance">
                {curriculum ? matrixName(curriculum, course.name) : course.name}
                {curriculum?.track && ` · ${titleCase(curriculum.track)}`}
            </h2>
            <ul className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground lg:flex-row lg:flex-wrap lg:gap-x-6">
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
                <SummaryItem icon={Building2}>
                    {unit ? unitLabel({ name: unit.name }) : 'Unidade não informada'}
                </SummaryItem>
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
                {estimate && curriculum && (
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
    value: number;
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
            <SelectTrigger size="sm" aria-label="Escolher matriz curricular">
                <SelectValue>
                    {(id) => {
                        const option = options.find(({ sigaa_id }) => sigaa_id === id);
                        return option
                            ? `Matriz ${option.code} – ${option.valid_from}`
                            : 'Escolher matriz';
                    }}
                </SelectValue>
            </SelectTrigger>
            <SelectContent>
                {[...groups].map(([name, matrices]) => (
                    <SelectGroup key={name}>
                        <SelectLabel>{name}</SelectLabel>
                        {matrices.toReversed().map((option) => (
                            <SelectItem key={option.sigaa_id} value={option.sigaa_id}>
                                {option.code} – {option.valid_from}
                                {option.track && ` · ${titleCase(option.track)}`}
                                {!option.active && ' · Inativa'}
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
            : 'Calculando integralização...';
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
            <Icon className="mt-1 size-3.5 shrink-0" />
            <span className="min-w-0">{children}</span>
        </li>
    );
}
