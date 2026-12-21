import { useWrappedSummary } from '@followw/core/lib/wrapped.ts';

/** Prepara a retrospectiva em segundo plano, para o card abrir sem espera. */
export function WrappedPreload() {
    useWrappedSummary({ poll: false });
    return null;
}
