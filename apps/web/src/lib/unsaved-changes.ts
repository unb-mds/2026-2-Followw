import { useEffect } from 'react';

/** Pede confirmação do navegador ao fechar ou recarregar a aba enquanto `active`. */
export function useUnsavedChangesWarning(active: boolean) {
    useEffect(() => {
        if (!active) return undefined;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [active]);
}
