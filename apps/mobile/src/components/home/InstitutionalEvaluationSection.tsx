import { formatClassroomDate } from '@followw/core/lib/classroom-details.ts';
import { openEvaluations } from '@followw/core/lib/institutional-evaluation.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronRight, ClipboardList } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export function InstitutionalEvaluationSection({ today }: { today: string }) {
    const router = useRouter();
    const { data = [] } = useQuery(evaluationsQueryOptions);
    const evaluations = openEvaluations(data, today);
    if (evaluations.length === 0) return null;

    return (
        <View accessibilityLabel="Avaliação institucional" className="mb-3 gap-2">
            {evaluations.map((evaluation) => (
                <Card key={evaluation.sigaa_id} size="sm" className="p-0">
                    <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={`${evaluation.answered ? 'Ver confirmação de' : 'Responder'} ${evaluation.title}`}
                        onPress={() =>
                            router.push({
                                pathname: '/avaliacao-institucional/[id]',
                                params: { id: evaluation.sigaa_id }
                            })
                        }
                        className="flex-row items-center gap-3 px-4 py-3 active:bg-primary/5"
                    >
                        <Icon
                            as={ClipboardList}
                            className="size-5 shrink-0 text-muted-foreground"
                        />
                        <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
                            <View className="min-w-0 flex-auto justify-center gap-0.5">
                                <Text className="text-sm leading-tight font-medium">
                                    Avaliação institucional
                                </Text>
                                <Text className="text-xs leading-none text-muted-foreground">
                                    {evaluation.answered ? 'Prazo: ' : 'Responda até '}
                                    <Text
                                        className={cn(
                                            'text-xs font-medium tabular-nums',
                                            !evaluation.answered && 'text-foreground'
                                        )}
                                    >
                                        {formatClassroomDate(evaluation.response_ends_on)}
                                    </Text>
                                </Text>
                            </View>
                            <Badge
                                variant="secondary"
                                className={cn(
                                    evaluation.answered ? 'bg-primary/10' : 'bg-warning/10'
                                )}
                            >
                                <Text
                                    className={cn(
                                        'text-xs font-medium',
                                        evaluation.answered ? 'text-primary' : 'text-warning'
                                    )}
                                >
                                    {evaluation.answered ? 'Concluída' : 'Pendente'}
                                </Text>
                            </Badge>
                        </View>
                        {!evaluation.answered && (
                            <Icon
                                as={ChevronRight}
                                className="size-4 shrink-0 text-muted-foreground"
                            />
                        )}
                    </Pressable>
                </Card>
            ))}
        </View>
    );
}
