import type { LucideIcon } from 'lucide-react-native';

import {
    emptyMenuReason,
    fallbackMenuSelection,
    type MealKey,
    type RestaurantSelection
} from '@followw/core/lib/restaurant.ts';
import { type DailyMenu } from '@followw/core/queries/restaurant.ts';
import { CalendarOff, UtensilsCrossed } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

export interface EmptyMeal {
    key: MealKey;
    label: string;
    icon: LucideIcon;
}

function emptyStateContent(
    reason: ReturnType<typeof emptyMenuReason>,
    campus: RestaurantSelection['campus'],
    meal: EmptyMeal
) {
    const mealName = meal.label.toLowerCase();
    if (reason === 'campus_closed') {
        return {
            icon: CalendarOff,
            title:
                campus === 'Ceilandia'
                    ? 'Sem refeições aos domingos'
                    : 'Sem refeições aos fins de semana',
            description:
                campus === 'Ceilandia'
                    ? 'Este campus não abre aos domingos.'
                    : 'Este campus não abre aos fins de semana.',
            hasAction: true
        };
    }
    if (reason === 'meal_not_offered') {
        return {
            icon: meal.icon,
            title:
                campus === 'Ceilandia'
                    ? `Sem ${mealName} aos sábados`
                    : `Sem ${mealName} neste campus`,
            description:
                campus === 'Ceilandia'
                    ? `Este campus não oferece ${mealName} aos sábados.`
                    : `Este campus não oferece ${mealName}.`,
            hasAction: false
        };
    }
    if (reason === 'closed_day') {
        return {
            icon: CalendarOff,
            title: 'Sem refeições neste dia',
            description: 'Este campus não tem atendimento nesta data.',
            hasAction: true
        };
    }
    if (reason === 'meal_unavailable') {
        return {
            icon: meal.icon,
            title: `Sem ${mealName} neste dia`,
            description: `Este campus não oferece ${mealName} nesta data.`,
            hasAction: false
        };
    }
    return {
        icon: UtensilsCrossed,
        title: 'Cardápio não publicado',
        description: 'Ainda não há pratos divulgados para esta refeição.',
        hasAction: true
    };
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
    const { icon, title, description, hasAction } = emptyStateContent(reason, campus, meal);
    const fallback = hasAction
        ? fallbackMenuSelection(weekMenus, selectedDate, defaults, campus)
        : null;

    return (
        <View className="items-center gap-3 py-4">
            <View className="size-12 items-center justify-center rounded-full bg-muted">
                <Icon as={icon} className="size-6" />
            </View>
            <View className="items-center gap-1">
                <Text className="font-semibold text-foreground">{title}</Text>
                <Text className="text-center text-sm text-muted-foreground">{description}</Text>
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
