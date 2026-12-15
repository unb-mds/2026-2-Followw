import type { Day } from '@followw/core/lib/schedule.ts';
import type { Campus, DailyMenu } from '@followw/core/queries/restaurant.ts';

import {
    emptyDayMenuReason,
    emptyMenuReason,
    formatMenuDay,
    previewMenuMeals
} from '@followw/core/lib/restaurant.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { CAMPUS_LABELS } from '@followw/core/queries/restaurant.ts';
import { useRouter } from 'expo-router';
import { Coffee, Soup, UtensilsCrossed } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { LinesSkeleton, LoadingSkeleton } from '@/components/LoadingSkeleton';
import { emptyMenuContent } from '@/components/ru/empty-menu';
import { SectionHeader } from '@/components/SectionHeader';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const MEAL_ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Soup };

interface PublicInfoSectionProps {
    campus: Campus;
    menus?: DailyMenu[];
    isLoading?: boolean;
    day: string;
    date?: string;
    now?: Day & { time: string };
}

export function PublicInfoSection({
    campus,
    menus,
    isLoading,
    day,
    date,
    now = nowInBrasilia()
}: PublicInfoSectionProps) {
    const router = useRouter();
    const selectedDate = date ?? now.date;
    const isToday = selectedDate === now.date;
    const meals = previewMenuMeals(menus ?? [], selectedDate, now);
    const published = meals.filter((meal) => meal.dish);
    const next = meals[0];
    const NextMealIcon = MEAL_ICONS[next.key];
    const emptyNotice = (meal: (typeof meals)[number]) => {
        const menu = menus?.find((item) => item.date === meal.date);
        return emptyMenuContent(
            emptyMenuReason(menu, campus, meal.date, meal.key),
            campus,
            meal.label
        ).description;
    };
    const emptyDayDescription = () => {
        const menu = menus?.find((item) => item.date === selectedDate);
        const reason = emptyDayMenuReason(menu, campus, selectedDate);
        return reason === 'unpublished'
            ? 'Ainda não há pratos divulgados para este dia.'
            : emptyMenuContent(reason, campus, '').description;
    };

    return (
        <View accessibilityLabel="RU">
            <SectionHeader title="RU" actionLabel="Ver cardápio" actionHref="/ru" />
            <Card size="sm" className="p-0">
                <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="Ver cardápio do RU"
                    onPress={() =>
                        router.navigate({
                            pathname: '/ru',
                            params: isToday
                                ? { date: next.date, meal: next.key }
                                : { date: selectedDate }
                        })
                    }
                    className={cn(
                        'gap-3 p-4 active:bg-primary/5',
                        isToday && 'justify-center gap-2',
                        isToday && (next.dish || isLoading) && 'min-h-24'
                    )}
                >
                    <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                        {isToday ? (
                            <View className="flex-row items-center gap-2">
                                <Icon
                                    as={NextMealIcon}
                                    className="size-3.5 shrink-0 text-muted-foreground"
                                />
                                <Text
                                    role="heading"
                                    aria-level={3}
                                    className="text-xs font-medium text-muted-foreground"
                                >
                                    {next.date === now.date
                                        ? next.label
                                        : `${next.label} · ${formatMenuDay(next.date, now.date)}`}
                                </Text>
                            </View>
                        ) : (
                            <Text className="text-xs font-semibold text-primary">
                                Pratos principais · {day}
                            </Text>
                        )}
                        <Text
                            numberOfLines={1}
                            className="ml-auto shrink text-xs font-medium text-muted-foreground"
                        >
                            Campus {CAMPUS_LABELS[campus]}
                        </Text>
                    </View>
                    {isLoading && published.length === 0 ? (
                        <LoadingSkeleton label="Carregando cardápio…">
                            <LinesSkeleton
                                lines={isToday ? ['h-8 w-3/4'] : ['w-full', 'w-full', 'w-full']}
                            />
                        </LoadingSkeleton>
                    ) : isToday ? (
                        <NextMeal meal={next} description={emptyNotice(next)} />
                    ) : published.length > 0 ? (
                        <View className="gap-1.5">
                            {published.map((meal) => (
                                <View key={meal.key} className="flex-row items-center gap-2">
                                    <Icon
                                        as={MEAL_ICONS[meal.key]}
                                        className="size-3.5 shrink-0 text-muted-foreground"
                                    />
                                    <Text className="w-24 shrink-0 text-xs text-muted-foreground">
                                        {meal.label}
                                    </Text>
                                    <Text
                                        numberOfLines={1}
                                        className="min-w-0 flex-1 text-sm font-semibold"
                                    >
                                        {meal.dish}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    ) : (
                        <EmptyNotice description={emptyDayDescription()} />
                    )}
                </Pressable>
            </Card>
        </View>
    );
}

function EmptyNotice({ description }: { description: string }) {
    return <Text className="text-xs text-muted-foreground">{description}</Text>;
}

function NextMeal({
    meal,
    description
}: {
    meal: ReturnType<typeof previewMenuMeals>[number];
    description: string;
}) {
    if (!meal.dish) return <EmptyNotice description={description} />;
    return <Text className="text-meal-preview font-medium">{meal.dish}</Text>;
}
