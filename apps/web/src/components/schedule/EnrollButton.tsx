import { useOnline } from '@followw/core/lib/online.ts';
import { totalHours } from '@followw/core/lib/planned-schedule.ts';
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

/** Só aparece com turmas do semestre em matrícula. Confirma e envia a solicitação; o diálogo fica aberto até a resposta. */
export function EnrollButton({
    enrollment,
    onSent,
    size,
    className
}: {
    enrollment: Enrollment;
    onSent?: () => void;
    size?: 'sm';
    className?: string;
}) {
    const { items, semester, isPending, isError, submit, reset } = enrollment;
    const [open, setOpen] = useState(false);
    const online = useOnline();
    const confirm = async () => {
        if (!(await submit())) return;
        setOpen(false);
        onSent?.();
    };

    if (items.length === 0) return null;
    return (
        <AlertDialog
            open={open}
            onOpenChange={(next) => {
                if (isPending) return;
                if (next) reset();
                setOpen(next);
            }}
        >
            <AlertDialogTrigger
                disabled={!online}
                render={<Button size={size} className={className} />}
            >
                Fazer matrícula
            </AlertDialogTrigger>
            <AlertDialogContent size="sm">
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        Solicitar matrícula em {plural(items.length, 'turma', 'turmas')}?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        São {totalHours(items)}h em {semester}. Ao confirmar, o Followw envia a
                        solicitação em seu nome.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {isError && (
                    <p role="alert" className="text-center text-sm text-destructive">
                        Não foi possível enviar a solicitação. Tente novamente.
                    </p>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isPending || !online}
                        onClick={() => void confirm()}
                    >
                        {isPending ? <LoadingText>Enviando…</LoadingText> : 'Confirmar'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
