import type { PublicCourse } from '@followw/core/queries/courses.ts';
import type { CurriculumOption } from '@followw/core/queries/curriculum.ts';
import type { LucideIcon } from 'lucide-react-native';

import { normalizeCurriculum } from '@followw/core/lib/curriculum/model.ts';
import { estimatedProgress } from '@followw/core/lib/curriculum/progress.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { hoursLabel, titleCase } from '@followw/core/lib/profile.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { curriculumQueryOptions, shiftLabels } from '@followw/core/queries/curriculum.ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChartPie, Clock3, GraduationCap, Layers } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import { Text } from '@/components/ui/text';

export interface CourseSummaryProps {
    course: Pick<PublicCourse, 'id' | 'name' | 'shift'>;
    entrySemester?: string | null;
    matrixId?: number;
    onMatrixChange?: (matrixId: number) => void;
    // estima a integralização com as matérias concluídas do aluno
    estimate?: boolean;
    download?: React.ReactNode;
}

/** Erros e carregamento ficam com a página; aqui só o que já estiver em cache. */
export function CourseSummary({
    course,
    entrySemester,
    matrixId,
    onMatrixChange,
    estimate,
    download
}: CourseSummaryProps) {
    const matrix = useQuery({
        ...curriculumQueryOptions(course.id, entrySemester, matrixId),
        placeholderData: keepPreviousData
    });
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
    const meta = curriculum && `Matriz ${curriculum.valid_from}`;
    const options = curriculum?.alternatives ?? [];

    return (
        <View accessibilityLabel="Informações do curso">
            <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
                <Text
                    role="heading"
                    aria-level={2}
                    className="min-w-0 basis-full text-xl leading-tight font-semibold tracking-tight text-foreground"
                >
                    {curriculum ? matrixName(curriculum, course.name) : course.name}
                    {curriculum?.track && ` · ${titleCase(curriculum.track)}`}
                </Text>
                <View className="flex-row items-center gap-2">
                    {curriculum && onMatrixChange && options.length > 1 ? (
                        <MatrixSelect
                            courseName={course.name}
                            options={options}
                            value={matrixId ?? curriculum.sigaa_id}
                            onChange={onMatrixChange}
                        />
                    ) : (
                        meta && (
                            <Text className="text-xs font-medium text-muted-foreground">
                                {meta}
                            </Text>
                        )
                    )}
                    {download}
                </View>
            </View>
            <View className="mt-4 gap-2">
                <SummaryItem icon={Clock3}>
                    <Text className="text-sm font-medium text-primary">
                        {[shift ? titleCase(shift) : 'Turno não informado', curriculum?.modality]
                            .filter(Boolean)
                            .join(' · ')}
                    </Text>
                </SummaryItem>
                {curriculum?.degree && (
                    <SummaryItem icon={GraduationCap}>
                        <Text className="text-sm text-muted-foreground">
                            {titleCase(curriculum.degree)}
                        </Text>
                    </SummaryItem>
                )}
                {curriculum && flow && (
                    <SummaryItem icon={Layers}>
                        <Text className="text-sm text-muted-foreground">
                            {[
                                plural(flow.periods.length, 'semestre', 'semestres'),
                                plural(
                                    flow.subjects.length,
                                    'matéria obrigatória',
                                    'matérias obrigatórias'
                                )
                            ].join(' · ')}
                        </Text>
                    </SummaryItem>
                )}
                {estimate && curriculum && !matrix.isPlaceholderData && (
                    <SummaryItem icon={ChartPie}>
                        <ProgressSummary completed={completed} progress={progress} />
                    </SummaryItem>
                )}
            </View>
        </View>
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
    const items = options.map((option) => ({
        value: String(option.sigaa_id),
        label: `Matriz ${option.valid_from}`
    }));

    return (
        <Select
            items={items}
            value={String(value)}
            onValueChange={(id) => {
                const parsed = Number(id);
                if (Number.isSafeInteger(parsed) && parsed > 0) onChange(parsed);
            }}
        >
            <SelectTrigger
                size="sm"
                className="h-7 rounded-full border-input"
                accessibilityLabel="Escolher matriz curricular"
            >
                <SelectValue placeholder="Escolher matriz" />
            </SelectTrigger>
            <SelectContent title="Escolher matriz curricular">
                {[...groups].map(([name, matrices]) => (
                    <SelectGroup key={name}>
                        <SelectLabel className="px-2 pt-2">{name}</SelectLabel>
                        {matrices.toReversed().map((option) => (
                            <SelectItem key={option.sigaa_id} value={String(option.sigaa_id)}>
                                {`${option.code} – ${option.valid_from}${option.track ? ` · ${titleCase(option.track)}` : ''}${!option.active ? ' · Inativa' : ''}`}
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
    let text: string;
    if (!completed.data) {
        text = completed.isError
            ? 'Histórico indisponível para estimar a integralização.'
            : 'Calculando integralização…';
    } else if (!progress) {
        text = 'Carga horária da matriz indisponível para estimar a integralização.';
    } else {
        const percent = progress.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        text = `Integralização estimada: ${hoursLabel(progress.completed)} de ${hoursLabel(progress.total)} (${percent}%)`;
    }
    return <Text className="text-sm text-muted-foreground tabular-nums">{text}</Text>;
}

function SummaryItem({ icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
    return (
        <View className="flex-row items-start gap-2">
            <Icon as={icon} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <View className="min-w-0 flex-1 flex-row">{children}</View>
        </View>
    );
}
