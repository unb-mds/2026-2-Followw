import { useReducedMotionPreference } from '#/lib/motion';

/** Duração do slide entre a home e o Wrapped; o mesmo valor está em `styles.css`. */
export const WRAPPED_TRANSITION_MS = 500;

const TRANSITIONS = {
    open: { types: ['wrapped-open'] },
    close: { types: ['wrapped-close'] }
};

/** `viewTransition` dos links: `open` desliza o Wrapped da direita, `close` o devolve. */
export function useCardTransition(direction: keyof typeof TRANSITIONS) {
    return useReducedMotionPreference() ? false : TRANSITIONS[direction];
}
