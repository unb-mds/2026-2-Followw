import { plural } from '@followw/core/lib/plural.ts';
import { X } from 'lucide-react';
import { m } from 'motion/react';

import { FloatingBar } from '#/components/FloatingBar';
import { Button } from '#/components/ui/button';
import { snappy } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

/** Barra flutuante de ações em lote; some (animada) quando a seleção zera. */
export function SelectionBar({
    label,
    count,
    open = count > 0,
    units,
    onClear,
    clearLabel = 'Limpar seleção',
    children
}: {
    label: string;
    count: number;
    /** Mantém a barra mesmo sem seleção, quando ainda há o que confirmar. */
    open?: boolean;
    units: [one: string, many: string];
    /** Sem ela, a barra não oferece limpar. */
    onClear?: () => void;
    clearLabel?: string;
    children: React.ReactNode;
}) {
    return (
        <FloatingBar open={open} label={label}>
            {onClear && (
                <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={clearLabel}
                    className="ml-1 rounded-full"
                    onClick={onClear}
                >
                    <X />
                </Button>
            )}
            <m.span
                key={count}
                className={cn('pr-2 whitespace-nowrap tabular-nums', !onClear && 'pl-3')}
                initial={{ scale: 0.85, opacity: 0.4 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={snappy}
            >
                {plural(count, ...units)}
            </m.span>
            {children}
        </FloatingBar>
    );
}
