import type { CSSProperties } from 'react';

import { useReducedMotionPreference } from '#/lib/motion';

/** Navegação do card da home para a tela de loading: o CSS anima os elementos de mesmo nome. */
export const WRAPPED_TRANSITION = { types: ['wrapped-card'] };

/** Para o `viewTransition` dos links entre o card e o loading (nas duas direções). */
export function useCardTransition() {
    return useReducedMotionPreference() ? false : WRAPPED_TRANSITION;
}

export type SharedPart = 'card' | 'year' | 'title' | 'subtitle' | 'cta';

export const shared = (part: SharedPart): CSSProperties => ({
    viewTransitionName: `wrapped-${part}`
});
