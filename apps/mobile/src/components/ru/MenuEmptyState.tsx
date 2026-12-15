import type { LucideIcon } from 'lucide-react-native';

import {
    emptyMenuReason,
    fallbackMenuSelection,
    type MealKey,
    type RestaurantSelection
} from '@followw/core/lib/restaurant.ts';
import { type DailyMenu } from '@followw/core/queries/restaurant.ts';
import { View } from 'react-native';

import { emptyMenuContent } from '@/components/ru/empty-menu';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export interface EmptyMeal {
    key: MealKey;
    label: string;
    icon: LucideIcon;
}

/** Explica por que não há cardápio e, quando faz sentido, leva ao dia mais próximo com pratos. */
export function MenuEmptyState({
    menu,
    weekMenus,
    selectedDate,
    campus,
    defaults,
    meal,
    onSelect
}: {
    menu: DailyMenu | undefined;
    weekMenus: readonly DailyMenu[] | undefined;
    selectedDate: string;
    campus: RestaurantSelection['campus'];
    defaults: RestaurantSelection;
    meal: EmptyMeal;
    onSelect: (change: Partial<RestaurantSelection>) => void;
}) {
    const reason = emptyMenuReason(menu, campus, selectedDate, meal.key);
    const content = emptyMenuContent(reason, campus, meal.label);
    const icon = content.icon ?? meal.icon;
    const fallback = content.hasAction
        ? fallbackMenuSelection(weekMenus, selectedDate, defaults, campus)
        : null;

    return (
        <View className="items-center gap-3 py-4">
            <View className="size-12 items-center justify-center rounded-full bg-muted">
                <Icon as={icon} className="size-6 text-muted-foreground" />
            </View>
            <View className="items-center gap-1">
                <Text className="text-center text-sm font-semibold text-foreground">
                    {content.title}
                </Text>
                <Text className="text-center text-sm text-muted-foreground">
                    {content.description}
                </Text>
            </View>
            {fallback && (
                <Button variant="outline" size="sm" onPress={() => onSelect(fallback)}>
                    <Text>
                        {fallback.date === defaults.date
                            ? 'Ver cardápio atual'
                            : 'Ver cardápio disponível'}
                    </Text>
                </Button>
            )}
        </View>
    );
}
