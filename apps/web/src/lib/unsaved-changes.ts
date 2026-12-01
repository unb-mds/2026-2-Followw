import { useBlocker } from '@tanstack/react-router';
import { useEffect } from 'react';

/** Avisa ao fechar a aba (navegador) e bloqueia a navegação interna enquanto `active`. */
export function useUnsavedChangesWarning(active: boolean) {
    useEffect(() => {
        if (!active) return undefined;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [active]);

    return useBlocker({
        shouldBlockFn: () => true,
        disabled: !active,
        enableBeforeUnload: false,
        withResolver: true
    });
}
