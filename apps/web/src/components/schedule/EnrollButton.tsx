import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';

import { useOnline } from '@followw/core/lib/online.ts';
import { classKey, totalHours } from '@followw/core/lib/planned-schedule.ts';
import { plural } from '@followw/core/lib/plural.ts';
import { useState } from 'react';

import type { Enrollment } from '#/components/schedule/useEnrollment';

import { LoadingText } from '#/components/LoadingText';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger
} from '#/components/ui/alert-dialog';
import { Button } from '#/components/ui/button';
import { cn } from '#/lib/shadcn';

/** Só aparece com mudanças no semestre em matrícula; o diálogo fica aberto até a resposta. */
export function EnrollButton({
    enrollment,
    onSent,
    size,
    className
}: {
    enrollment: Enrollment;
    /** Só com turmas solicitadas: uma retirada não tem resultado a mostrar. */
    onSent?: () => void;
    size?: 'sm';
    className?: string;
}) {
    const { items, removals, result, hasChanges, semester, isPending, message, submit, reset } =
        enrollment;
    const [open, setOpen] = useState(false);
    const [startedUpdating, setStartedUpdating] = useState(false);
    const updating = open ? startedUpdating || removals.length > 0 : removals.length > 0;
    const online = useOnline();
    const confirm = async () => {
        if (!(await submit())) return;
        setOpen(false);
        if (items.length) onSent?.();
    };
    const resultHours = result.every((item) => item.hours != null)
        ? `, somando ${totalHours(result)}h`
        : '';
    const itemsHours = items.every((item) => item.hours != null)
        ? `São ${totalHours(items)}h em ${semester}. `
        : '';

    if (!semester || (!hasChanges && !open)) return null;
    return (
        <AlertDialog
            open={open}
            onOpenChange={(next) => {
                if (isPending) return;
                if (next) {
                    reset();
                    setStartedUpdating(removals.length > 0);
                }
                setOpen(next);
            }}
        >
            <AlertDialogTrigger
                disabled={!online}
                render={<Button size={size} className={className} />}
            >
                {removals.length > 0 ? 'Atualizar matrícula' : 'Fazer matrícula'}
            </AlertDialogTrigger>
            <AlertDialogContent size="sm">
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {updating
                            ? `Atualizar matrícula em ${semester}?`
                            : `Solicitar matrícula em ${plural(items.length, 'turma', 'turmas')}?`}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {updating
                            ? result.length
                                ? `A solicitação fica com ${plural(result.length, 'turma', 'turmas')}${resultHours}. `
                                : 'Você fica sem turmas solicitadas neste semestre. '
                            : itemsHours}
                        Ao confirmar, o Followw envia a {updating ? 'atualização' : 'solicitação'}{' '}
                        em seu nome.
                        {removals.length > 0 &&
                            items.length > 0 &&
                            ' A retirada ocorre primeiro. Se o SIGAA recusar a nova turma, a anterior não será restaurada automaticamente.'}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {updating && (
                    <div className="flex max-h-60 flex-col gap-3 overflow-y-auto text-sm">
                        <Changes
                            label="Sai da matrícula"
                            items={removals}
                            color="text-destructive"
                        />
                        <Changes label="Entra na matrícula" items={items} color="text-primary" />
                    </div>
                )}
                {message && (
                    <p role="alert" className="text-center text-sm text-destructive">
                        {message}
                    </p>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isPending || !online || !hasChanges}
                        onClick={() => void confirm()}
                    >
                        {isPending ? <LoadingText>Enviando…</LoadingText> : 'Confirmar'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

function Changes({
    label,
    items,
    color
}: {
    label: string;
    items: readonly PlannedClass[];
    color: string;
}) {
    if (items.length === 0) return null;
    return (
        <section aria-label={label} className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold text-muted-foreground">{label}</h3>
            <ul className="flex flex-col gap-1.5">
                {items.map((item) => (
                    <li key={classKey(item)} className="flex flex-col">
                        <span className={cn('leading-snug font-medium', color)}>{item.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                            {item.code} · T{item.number}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
