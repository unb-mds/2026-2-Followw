import type { components } from '@followw/core/queries/schema.gen.ts';

import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { useState } from 'react';

import type { UserProfile } from '#/queries/me';

import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogCancel
} from '#/components/ui/alert-dialog';
import { Button } from '#/components/ui/button';
import { Checkbox } from '#/components/ui/checkbox';
import { Label } from '#/components/ui/label';
import { useDeleteAccountData } from '#/queries/auth';

type Reason = components['schemas']['DeletionSurvey']['reason'];
const reasons = [
    { value: 'unused', label: 'Não uso mais o Followw' },
    { value: 'graduated', label: 'Concluí meu curso' },
    { value: 'privacy', label: 'Preocupação com a privacidade' },
    { value: 'technical', label: 'Tive problemas técnicos' },
    { value: 'other', label: 'Outro motivo' }
] as const;

export function DeleteAccountForm({
    user,
    onDeleted
}: {
    user: Pick<UserProfile, 'name' | 'registration'>;
    onDeleted: () => void;
}) {
    const [reason, setReason] = useState<Reason>(null);
    const [comment, setComment] = useState('');
    const online = useOnline();
    const [acknowledged, setAcknowledged] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const deletion = useDeleteAccountData(onDeleted);

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-foreground">Confirmar exclusão</h2>
            <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/8">
                <p className="text-sm text-muted-foreground">
                    {user.name ? `${user.name} · ` : ''}Matrícula {user.registration}
                </p>
                <div className="flex flex-col gap-2 rounded-xl bg-destructive/10 p-4 text-sm">
                    <p className="font-semibold">Aplicativos</p>
                    <p>
                        Se você tiver aplicativos conectados ao Followw, pode perder o acesso a
                        eles. Os aplicativos criados por você serão removidos e deixarão de
                        funcionar para todos os usuários.
                    </p>
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="reason">Por que você está saindo? (opcional)</Label>
                    <select
                        id="reason"
                        className="rounded-lg border bg-background p-3 text-sm"
                        disabled={deletion.isPending}
                        value={reason ?? ''}
                        onChange={(event) =>
                            setReason(
                                reasons.find(({ value }) => value === event.target.value)?.value ??
                                    null
                            )
                        }
                    >
                        <option value="">Prefiro não responder</option>
                        {reasons.map(({ value, label }) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                    <Label htmlFor="comment">Comentário (opcional)</Label>
                    <textarea
                        id="comment"
                        className="rounded-lg border bg-background p-3 text-sm"
                        rows={3}
                        maxLength={500}
                        value={comment}
                        disabled={deletion.isPending}
                        onChange={(event) => setComment(event.target.value)}
                        aria-describedby="feedback-info"
                    />
                    <p id="feedback-info" className="text-sm text-muted-foreground">
                        Guardamos sua resposta separada da conta após a exclusão. Evite dados
                        pessoais. Limite de 500 caracteres.
                    </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-h-10 items-center gap-3">
                        <Checkbox
                            id="acknowledge-deletion"
                            checked={acknowledged}
                            onCheckedChange={(checked) => setAcknowledged(checked)}
                            disabled={deletion.isPending}
                        />
                        <Label
                            htmlFor="acknowledge-deletion"
                            className="min-h-10 text-sm leading-6"
                        >
                            Entendi o que será apagado e o que será mantido.
                        </Label>
                    </div>
                    {!online && (
                        <output className="text-sm text-muted-foreground">{OFFLINE_MESSAGE}</output>
                    )}
                    <Button
                        variant="destructive"
                        disabled={!online || !acknowledged || deletion.isPending}
                        onClick={() => {
                            deletion.reset();
                            setConfirming(true);
                        }}
                    >
                        Excluir meus dados
                    </Button>
                </div>
            </div>
            <AlertDialog
                open={confirming}
                onOpenChange={(open) => {
                    if (!deletion.isPending) setConfirming(open);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir seus dados do Followw?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Suas marcações e preferências serão perdidas e você será desconectado.
                            Seus dados no SIGAA continuarão intactos.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {deletion.isError && (
                        <p role="alert" className="text-sm text-destructive">
                            Não foi possível concluir a exclusão. Tente novamente.
                        </p>
                    )}
                    {!online && (
                        <output className="text-sm text-muted-foreground">{OFFLINE_MESSAGE}</output>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deletion.isPending}>
                            Cancelar
                        </AlertDialogCancel>
                        <Button
                            variant="destructive"
                            disabled={!online || deletion.isPending}
                            onClick={() => {
                                if (!deletion.isPending && online && acknowledged)
                                    deletion.mutate(
                                        reason || comment.trim()
                                            ? { body: { reason, comment: comment.trim() } }
                                            : {}
                                    );
                            }}
                        >
                            {deletion.isPending ? 'Excluindo…' : 'Confirmar exclusão'}
                        </Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    );
}
