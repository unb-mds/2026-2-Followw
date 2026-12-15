import type { GridSemester } from '@followw/core/lib/planned-schedule.ts';

import { View } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const TIME_WIDTH = 84;

/** Tabela da grade para a imagem exportada, como a do PNG do web. */
export function WeeklyTable({ grid: { rows, days } }: { grid: GridSemester }) {
    if (rows.length === 0) return null;
    const column = { flex: 1 };
    return (
        <View className="w-full min-w-0 overflow-hidden rounded-lg border border-border">
            <View className="flex-row bg-foreground dark:bg-background">
                <Text
                    style={{ width: TIME_WIDTH }}
                    className="p-2 text-center text-xs font-bold text-background dark:text-foreground"
                >
                    Horários
                </Text>
                {days.map(({ label }) => (
                    <Text
                        key={label}
                        style={column}
                        className="p-2 text-center text-xs font-bold text-background dark:text-foreground"
                    >
                        {label}
                    </Text>
                ))}
            </View>
            {rows.map(({ start, end, cells }) => (
                <View key={start} className="flex-row border-t border-border">
                    <View style={{ width: TIME_WIDTH }} className="justify-center bg-muted p-2">
                        <Text className="text-center text-xs font-medium tabular-nums">
                            {start}–{end}
                        </Text>
                    </View>
                    {cells.map((entry, index) => (
                        <View
                            key={days[index].label}
                            style={column}
                            className={cn(
                                'items-center justify-center border-l border-border p-2',
                                entry && 'bg-primary/5'
                            )}
                        >
                            {entry ? (
                                <>
                                    <Text className="text-xs font-semibold text-primary">
                                        {entry.code}
                                    </Text>
                                    <Text className="text-xs text-primary">T{entry.number}</Text>
                                </>
                            ) : (
                                <Text className="text-xs text-muted-foreground">—</Text>
                            )}
                        </View>
                    ))}
                </View>
            ))}
        </View>
    );
}
