import type { EmptyMenuReason } from '@followw/core/lib/restaurant.ts';
import type { Campus } from '@followw/core/queries/restaurant.ts';
import type { LucideIcon } from 'lucide-react-native';

import { CalendarOff, UtensilsCrossed } from 'lucide-react-native';

/** Texto do aviso de cardápio vazio, o mesmo na aba do RU e no card da home. */
export function emptyMenuContent(
    reason: EmptyMenuReason,
    campus: Campus,
    mealLabel: string
): { icon: LucideIcon | null; title: string; description: string; hasAction: boolean } {
    const mealName = mealLabel.toLowerCase();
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
            icon: null,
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
            icon: null,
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
