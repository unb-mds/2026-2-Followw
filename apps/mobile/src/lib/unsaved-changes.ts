import { usePreventRemove } from 'expo-router';
import { useState } from 'react';

/** Bloqueia a saída da tela (voltar, gesto, botão do Android) enquanto `active`; `proceed` confirma a saída. */
export function useUnsavedChangesWarning(active: boolean) {
    const [leave, setLeave] = useState<(() => void) | null>(null);
    usePreventRemove(active, ({ repeat }) => setLeave(() => repeat));
    return {
        blocked: leave !== null,
        proceed: () => leave?.(),
        reset: () => setLeave(null)
    };
}
