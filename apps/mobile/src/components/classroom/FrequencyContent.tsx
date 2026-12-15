import type {
    ClassroomFrequency,
    Lesson,
    LessonMarkStatus
} from '@followw/core/queries/classrooms.ts';
import type { TriggerRef } from '@rn-primitives/dropdown-menu';

import {
    daysFrom,
    formatClassroomDate,
    formatClassroomWeekday,
    formatRelativeDay,
    frequencyTone,
    isLessonSelectable,
    lessonRuns,
    type MarkLessons
} from '@followw/core/lib/classroom-details.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { Portal } from '@rn-primitives/portal';
import { CalendarDays, Menu } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { LessonCalendar } from '@/components/classroom/LessonCalendar';
import { LESSON_VIEW, LessonMenuContent } from '@/components/classroom/LessonMenu';
import { ListCard, Meter } from '@/components/ListCard';
import { repeat } from '@/components/LoadingSkeleton';
import { SelectionBar } from '@/components/SelectionBar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupIcon, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

const FREQUENCY_TONE = {
    ok: undefined,
    warning: 'text-warning',
    danger: 'text-destructive'
} as const;

// Aviso no fim da lista de aulas enquanto a frequência não está toda registrada.
const FREQUENCY_NOTICE: Partial<Record<ClassroomFrequency['frequency_status'], string>> = {
    nao_registrada: 'A frequência ainda não foi lançada pelo professor.',
    parcialmente_registrada: 'Algumas aulas ainda não tiveram a frequência registrada.'
};

export function FrequencyContent({
    data,
    onMark,
    pending
}: {
    data: ClassroomFrequency;
    onMark: MarkLessons;
    pending: boolean;
}) {
    const { totals, lessons } = data;
    const notice = FREQUENCY_NOTICE[data.frequency_status];
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
    const [view, setView] = useState<'list' | 'calendar'>('list');
    // a aula some da seleção quando deixa de ser selecionável (marcada ou registrada)
    const selected = lessons.filter(
        (lesson) => isLessonSelectable(lesson) && selectedIds.has(lesson.id)
    );

    const marked = lessons.filter((lesson) => lesson.marked);

    const toggle = (lesson: Lesson, checked: boolean) =>
        setSelectedIds((ids) => {
            const next = new Set(ids);
            if (checked) next.add(lesson.id);
            else next.delete(lesson.id);
            return next;
        });
    const markSelected = (status: LessonMarkStatus) => {
        onMark(selected, status);
        setSelectedIds(new Set());
    };

    return (
        <View className="flex-col gap-2">
            <FrequencySummary data={data} />
            {totals?.estimated && (
                <Text className="px-1 text-xs text-muted-foreground">
                    Frequência estimada com as aulas marcadas por você.
                </Text>
            )}
            {(lessons.length > 0 || notice) && (
                <View>
                    {lessons.length > 0 && (
                        <View className="mb-2 flex-row items-center gap-2 px-1">
                            <Text role="heading" aria-level={3} className="text-sm font-semibold">
                                Aulas{' '}
                                <Text className="text-sm font-normal text-muted-foreground">
                                    {lessons.length}
                                </Text>
                            </Text>
                            {marked.length > 0 && view === 'list' && (
                                <Button
                                    variant="ghost"
                                    size="xs"
                                    disabled={pending}
                                    className="ml-auto"
                                    onPress={() => onMark(marked, null)}
                                >
                                    <Text className="text-muted-foreground">Limpar marcações</Text>
                                </Button>
                            )}
                            <ToggleGroup
                                type="single"
                                spacing={0}
                                accessibilityLabel="Visualização das aulas"
                                size="sm"
                                variant="outline"
                                value={view}
                                onValueChange={(next) => {
                                    if (!next) return;
                                    setView(next === 'calendar' ? 'calendar' : 'list');
                                    setSelectedIds(new Set());
                                }}
                                className={
                                    marked.length > 0 && view === 'list' ? undefined : 'ml-auto'
                                }
                            >
                                <ToggleGroupItem value="list" accessibilityLabel="Lista" isFirst>
                                    <ToggleGroupIcon as={Menu} />
                                </ToggleGroupItem>
                                <ToggleGroupItem
                                    value="calendar"
                                    accessibilityLabel="Calendário"
                                    isLast
                                >
                                    <ToggleGroupIcon as={CalendarDays} />
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </View>
                    )}
                    <View className="gap-2">
                        {lessons.length > 0 &&
                            (view === 'calendar' ? (
                                <LessonCalendar
                                    lessons={lessons}
                                    onMark={onMark}
                                    pending={pending}
                                />
                            ) : (
                                <ListCard className="max-h-96 px-0">
                                    <ScrollView nestedScrollEnabled className="px-3">
                                        {lessons.map((lesson, index) => (
                                            <View
                                                key={lesson.id}
                                                className={
                                                    index > 0 ? 'border-t border-border' : undefined
                                                }
                                            >
                                                <LessonRow
                                                    lesson={lesson}
                                                    onMark={onMark}
                                                    pending={pending}
                                                    selected={selectedIds.has(lesson.id)}
                                                    onSelect={(checked) => toggle(lesson, checked)}
                                                />
                                            </View>
                                        ))}
                                    </ScrollView>
                                </ListCard>
                            ))}
                        {notice && (
                            <Text className="px-1 text-center text-sm text-muted-foreground">
                                {notice}
                            </Text>
                        )}
                    </View>
                </View>
            )}
            <FloatingSelection
                count={selected.length}
                pending={pending}
                onClear={() => setSelectedIds(new Set())}
                onMark={markSelected}
            />
        </View>
    );
}

function FloatingSelection({
    count,
    pending,
    onClear,
    onMark
}: {
    count: number;
    pending: boolean;
    onClear: () => void;
    onMark: (status: LessonMarkStatus) => void;
}) {
    return (
        <Portal name="frequency-selection">
            <SelectionBar
                label="Marcar aulas selecionadas"
                count={count}
                units={['aula', 'aulas']}
                onClear={onClear}
            >
                {(['presente', 'falta'] as const).map((mark) => {
                    const option = LESSON_VIEW[mark];
                    return (
                        <Button
                            key={mark}
                            variant="ghost"
                            size="sm"
                            disabled={pending}
                            className="rounded-full"
                            onPress={() => onMark(mark)}
                        >
                            <Icon as={option.icon} className={cn('size-3.5', option.color)} />
                            <Text className={option.color}>{option.name}</Text>
                        </Button>
                    );
                })}
            </SelectionBar>
        </Portal>
    );
}

/** Totais de presença com o andamento das aulas; só o andamento enquanto não há totais. */
export function FrequencySummary({ data }: { data: ClassroomFrequency }) {
    const { totals } = data;

    return totals ? (
        <Card size="sm" className="gap-0 py-0">
            <View className="flex-row border-b border-border">
                <Stat label="Presenças" value={totals.presences} />
                <Stat
                    label="Faltas"
                    value={
                        <>
                            {totals.absences}
                            {totals.max_absences !== null && (
                                <Text className="text-sm font-medium text-foreground">
                                    {' '}
                                    / {totals.max_absences}
                                </Text>
                            )}
                        </>
                    }
                    className={totals.absences > 0 ? 'text-destructive' : undefined}
                    bordered
                />
                <Stat
                    label="Frequência"
                    value={`${totals.percentage.toLocaleString('pt-BR')}%`}
                    className={FREQUENCY_TONE[frequencyTone(totals.percentage)]}
                    bordered
                />
            </View>
            <LessonsProgress data={data} />
        </Card>
    ) : (
        <ListCard>
            <Meter
                label="Andamento das aulas"
                value={data.progress.percentage}
                detail={`${data.progress.taught} / ${data.progress.total}`}
            />
        </ListCard>
    );
}

const RUN_COLOR = {
    presente: 'bg-primary',
    falta: 'bg-destructive',
    nao_registrada: 'bg-muted-foreground/40'
} as const;

/** Andamento das aulas com as dadas divididas em sequências de presenças e faltas. */
function LessonsProgress({ data }: { data: ClassroomFrequency }) {
    const { percentage, taught, total } = data.progress;
    const filled = Math.min(100, Math.max(0, percentage));
    const runs = lessonRuns(data.lessons);

    return (
        <View className="px-3 py-3">
            <View className="flex-row items-baseline justify-between gap-2">
                <Text role="heading" aria-level={3} className="text-sm font-medium">
                    Andamento das aulas
                </Text>
                <Text className="text-sm font-semibold text-primary tabular-nums">
                    {percentage.toLocaleString('pt-BR')}%
                </Text>
            </View>
            <View
                role="progressbar"
                aria-label="Andamento das aulas"
                aria-valuenow={filled}
                className="mt-2 h-1.5 flex-row gap-1"
            >
                {filled > 0 && runs.length > 0 && (
                    <View className="flex-row gap-1" style={{ width: `${filled}%` }}>
                        {runs.map((run) => (
                            <View
                                key={run.id}
                                className={cn('min-w-1 rounded-full', RUN_COLOR[run.status])}
                                style={{ flexGrow: run.count }}
                            />
                        ))}
                    </View>
                )}
                {filled < 100 && <View className="flex-1 rounded-full bg-muted" />}
            </View>
            <Text className="mt-1.5 text-xs text-muted-foreground">
                {taught} / {total}
            </Text>
        </View>
    );
}

function LessonRow({
    lesson,
    onMark,
    pending,
    selected,
    onSelect
}: {
    lesson: Lesson;
    onMark: MarkLessons;
    pending: boolean;
    selected: boolean;
    onSelect: (checked: boolean) => void;
}) {
    const view = LESSON_VIEW[lesson.status];
    const label = view.name;

    // presença e falta tingem a linha toda; os textos secundários só esmaecem
    const tinted = lesson.status === 'presente' || lesson.status === 'falta';
    const tint = tinted ? view.color : undefined;
    const days = daysFrom(nowInBrasilia().date, lesson.occurred_on);
    const relativeDay = days === 0 || days === -1 ? formatRelativeDay(days) : null;
    const struck = lesson.status === 'cancelada' ? 'line-through' : undefined;
    const secondary = tinted ? 'text-xs opacity-70' : 'text-xs text-muted-foreground';

    return (
        <View className="flex-row flex-wrap items-center gap-2 py-2.5">
            {isLessonSelectable(lesson) ? (
                <SelectableLesson
                    lesson={lesson}
                    onMark={onMark}
                    pending={pending}
                    selected={selected}
                    onSelect={onSelect}
                />
            ) : lesson.marked ? (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        accessibilityLabel={`Situação de ${formatClassroomDate(lesson.occurred_on)}, aula: ${label}. Alterar situação.`}
                        disabled={pending}
                        hitSlop={8}
                        className={cn(
                            'size-4 shrink-0 items-center justify-center rounded-full active:opacity-70',
                            pending && 'opacity-50'
                        )}
                    >
                        <Icon as={view.icon} className={cn('size-4', view.color)} />
                    </DropdownMenuTrigger>
                    <LessonMenuContent lessons={[lesson]} onMark={onMark} />
                </DropdownMenu>
            ) : (
                <Icon as={view.icon} className={cn('size-4 shrink-0', view.color)} />
            )}
            {relativeDay ? (
                <Text className={cn('text-sm', tint, struck)}>{relativeDay}</Text>
            ) : (
                <>
                    <Text className={cn('text-sm tabular-nums', tint, struck)}>
                        {formatClassroomDate(lesson.occurred_on)}
                    </Text>
                    <Text className={cn(secondary, tint)}>
                        {formatClassroomWeekday(lesson.occurred_on)}
                    </Text>
                </>
            )}
            {lesson.marked && <Text className={cn(secondary, tint)}>Marcada</Text>}
            <Text className={cn('ml-auto text-xs font-medium', view.color)}>{label}</Text>
        </View>
    );
}

/** Checkbox que, ao ser segurado, abre o menu só desta aula. */
function SelectableLesson({
    lesson,
    onMark,
    pending,
    selected,
    onSelect
}: {
    lesson: Lesson;
    onMark: MarkLessons;
    pending: boolean;
    selected: boolean;
    onSelect: (checked: boolean) => void;
}) {
    const anchor = useRef<TriggerRef>(null);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild ref={anchor}>
                <View className="shrink-0">
                    <Checkbox
                        accessibilityLabel={`Selecionar aula de ${formatClassroomDate(lesson.occurred_on)}`}
                        checked={selected}
                        disabled={pending}
                        onCheckedChange={onSelect}
                        onLongPress={() => anchor.current?.open()}
                        className="rounded-full"
                    />
                </View>
            </DropdownMenuTrigger>
            <LessonMenuContent lessons={[lesson]} onMark={onMark} />
        </DropdownMenu>
    );
}

function Stat({
    label,
    value,
    className,
    bordered
}: {
    label: string;
    value: React.ReactNode;
    className?: string;
    bordered?: boolean;
}) {
    return (
        <View className={cn('flex-1 px-3 py-3', bordered && 'border-l border-border')}>
            <Text className="text-xs font-medium text-muted-foreground">{label}</Text>
            <Text
                className={cn(
                    'mt-1 text-2xl font-semibold tracking-tight text-primary tabular-nums',
                    className
                )}
            >
                {value}
            </Text>
        </View>
    );
}

export function FrequencySummarySkeleton() {
    return (
        <Card size="sm" className="gap-0 py-0">
            <View className="flex-row border-b border-border">
                {repeat(3, (index) => (
                    <View
                        className={cn(
                            'flex-1 gap-2 px-3 py-3',
                            index > 0 && 'border-l border-border'
                        )}
                    >
                        <Skeleton className="h-3 w-16" />
                        <Skeleton className="h-7 w-12" />
                    </View>
                ))}
            </View>
            <View className="gap-2 px-3 py-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-2 w-full" />
            </View>
        </Card>
    );
}

export function FrequencyContentSkeleton() {
    return (
        <>
            <FrequencySummarySkeleton />
            <Skeleton className="mt-2 h-5 w-24" />
            <ListCard>
                {repeat(6, () => (
                    <View className="flex-row items-center gap-2 py-2.5">
                        <Skeleton className="size-4 shrink-0 rounded-full" />
                        <Skeleton className="h-4 w-1/3" />
                        <Skeleton className="ml-auto h-6 w-20 rounded-full" />
                    </View>
                ))}
            </ListCard>
        </>
    );
}
