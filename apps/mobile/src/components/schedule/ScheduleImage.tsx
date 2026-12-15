import type { GridSemester } from '@followw/core/lib/planned-schedule.ts';

import { classKey } from '@followw/core/lib/planned-schedule.ts';
import { describeSchedule } from '@followw/core/lib/schedule.ts';
import { View } from 'react-native';

import { ImageExport } from '@/components/ImageExport';
import { WeeklyTable } from '@/components/schedule/WeeklyTable';
import { Text } from '@/components/ui/text';

const IMAGE_WIDTH = 600;

function Snapshot({ grid }: { grid: GridSemester[] }) {
    return (
        <View style={{ width: IMAGE_WIDTH }} className="gap-8 bg-background p-6">
            {grid.map((semester) => (
                <View key={semester.semester} className="gap-4">
                    <Text className="text-2xl font-bold">Minha grade · {semester.semester}</Text>
                    <WeeklyTable grid={semester} />
                    <View className="gap-2">
                        {semester.classes.map((item) => {
                            const details = [
                                item.room,
                                item.professors.map(({ name }) => name).join(', ')
                            ]
                                .filter(Boolean)
                                .join(' · ');
                            return (
                                <View
                                    key={classKey(item)}
                                    className="gap-0.5 rounded-xl border border-border bg-card p-3"
                                >
                                    <View className="flex-row justify-between gap-2">
                                        <Text className="flex-1 text-xs font-semibold text-primary tabular-nums">
                                            {describeSchedule(item.schedule) ?? 'Horário a definir'}
                                        </Text>
                                        <Text className="text-xs font-medium text-muted-foreground">
                                            {item.code} · T{item.number}
                                        </Text>
                                    </View>
                                    <Text className="text-sm font-semibold">{item.name}</Text>
                                    {details ? (
                                        <Text className="text-xs text-muted-foreground">
                                            {details}
                                        </Text>
                                    ) : null}
                                </View>
                            );
                        })}
                    </View>
                </View>
            ))}
            <Text className="text-center text-xs font-medium text-muted-foreground">
                followw.app
            </Text>
        </View>
    );
}

/** Grade exportada como imagem pelo share sheet. */
export function ScheduleImageExport({
    grid,
    onDone
}: {
    grid: GridSemester[];
    onDone: (failed: boolean) => void;
}) {
    return (
        <ImageExport width={IMAGE_WIDTH} title="Minha grade" onDone={onDone}>
            <Snapshot grid={grid} />
        </ImageExport>
    );
}
