import type { ScheduledClass } from '@followw/core/lib/schedule.ts';
import type { WeekLesson } from '@followw/core/queries/lessons.ts';
import type { ComponentType } from 'react';

import type { UserProfile } from '#/queries/me';

type NoProps = Record<string, never>;

/** Pontos do app onde um tema pode encaixar conteúdo próprio. */
export interface ThemeSlots {
    // sobre a página inteira (neve, luzes...)
    'app-overlay': NoProps;
    // enfeite sobre o logo
    'logo-accessory': NoProps;
    // faixa no topo da home
    'home-top': {
        user: UserProfile | null;
        classes: ScheduledClass<WeekLesson>[];
        isToday: boolean;
        label: string;
    };
    // fundo decorativo do cartão de destaque (convite de login)
    'hero-decor': NoProps;
    'login-hero': NoProps;
    'login-heading': NoProps;
    'error-illustration': NoProps;
    'search-empty': NoProps;
    'meal-highlight-decor': NoProps;
    'profile-decor': NoProps;
}

export type SlotName = keyof ThemeSlots;

export interface ThemeDefinition {
    /** Valor de `data-theme` e da escolha salva. */
    id: string;
    label: string;
    /** Miniatura na tela de aparência; sem ela, usa a genérica. */
    Preview?: ComponentType;
    slots?: { [K in SlotName]?: ComponentType<ThemeSlots[K]> };
}
