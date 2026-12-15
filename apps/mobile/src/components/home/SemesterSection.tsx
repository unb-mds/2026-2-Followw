import { getActiveSemester } from '@followw/core/calendar.ts';
import { semesterCountdown } from '@followw/core/lib/semester-dates.ts';
import { useRouter } from 'expo-router';
import { CalendarDays } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { InstitutionalEvaluationSection } from '@/components/home/InstitutionalEvaluationSection';
import { SemesterProgress } from '@/components/home/SemesterProgress';
import { SectionHeader } from '@/components/SectionHeader';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export function SemesterSection({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const router = useRouter();
    const semester = getActiveSemester(today);
    const progress = semester && semesterCountdown(semester, today);

    return (
        <View accessibilityLabel="Semestre">
            <View className="mb-3 flex-row items-center justify-between gap-2">
                <SectionHeader title="Semestre" className="mb-0" />
                {semester && (
                    <Text className="px-2.5 text-sm font-medium text-primary tabular-nums">
                        {semester.semester}
                    </Text>
                )}
            </View>
            {loggedIn && <InstitutionalEvaluationSection today={today} />}
            <View className="flex-row gap-3">
                {progress && (
                    <SemesterProgress
                        remaining={progress.remaining}
                        percent={progress.percent}
                        countdownLabel={progress.label}
                    />
                )}
                <Card size="sm" className={cn('p-0', progress ? 'flex-1' : 'w-full')}>
                    <Pressable
                        accessibilityRole="link"
                        accessibilityLabel="Calendário"
                        onPress={() => router.push('/calendario')}
                        className="min-h-24 flex-1 items-center justify-center gap-2 px-2 py-3 active:bg-primary/5"
                    >
                        <Icon as={CalendarDays} className="size-6 text-muted-foreground" />
                        <Text className="text-center text-sm leading-tight font-normal text-foreground">
                            Calendário
                        </Text>
                    </Pressable>
                </Card>
            </View>
        </View>
    );
}
