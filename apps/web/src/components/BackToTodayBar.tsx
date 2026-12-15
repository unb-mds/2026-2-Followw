import { CalendarDays } from 'lucide-react';

import { FloatingBar } from '#/components/FloatingBar';
import { Button } from '#/components/ui/button';

/** Atalho para voltar ao dia atual depois de escolher outro. */
export function BackToTodayBar({ open, onBack }: { open: boolean; onBack: () => void }) {
    return (
        <FloatingBar open={open} label="Dia selecionado">
            <Button
                variant="ghost"
                size="sm"
                className="rounded-full text-primary"
                onClick={onBack}
            >
                <CalendarDays aria-hidden="true" />
                Voltar para hoje
            </Button>
        </FloatingBar>
    );
}
