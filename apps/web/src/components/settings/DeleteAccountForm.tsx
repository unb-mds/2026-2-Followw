import type { components } from '@followw/core/queries/schema.gen.ts';

import { OFFLINE_MESSAGE, useOnline } from '@followw/core/lib/online.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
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
import { Card, CardContent } from '#/components/ui/card';
import { Checkbox } from '#/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel, FieldSet } from '#/components/ui/field';
import { Label } from '#/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { Textarea } from '#/components/ui/textarea';
import { useDeleteAccountData } from '#/queries/auth';

export function DeleteAccountForm({
    user,
    onDeleted
}: {
    user: Pick<UserProfile, 'name' | 'registration'>;
    onDeleted: () => void;
}) {
    const [survey, setSurvey] = useState<DeletionSurvey>({});
    const online = useOnline();
    const [acknowledged, setAcknowledged] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const deletion = useDeleteAccountData(onDeleted);

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-foreground">Confirmar exclusão</h2>
            <Card>
                <CardContent className="flex flex-col gap-3">
                    <p className="text-sm text-muted-foreground">
                        {user.name ? `${user.name} · ` : ''}Matrícula {user.registration}
                    </p>
                    <div className="flex flex-col gap-2 rounded-xl bg-destructive/10 p-4 text-sm">
                        <p className="font-semibold">Aplicativos</p>
                        <p>
                            Os apps conectados perderão o acesso aos seus dados. Os apps criados por
                            você serão removidos e deixarão de funcionar para todos.
                        </p>
                    </div>
                    <DeletionSurveyFields
                        value={survey}
                        onChange={setSurvey}
                        disabled={deletion.isPending}
                    />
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
                            <output className="text-sm text-muted-foreground">
                                {OFFLINE_MESSAGE}
                            </output>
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
                </CardContent>
            </Card>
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
                            {deletion.error instanceof ApiError && deletion.error.status === 422
                                ? 'Cancele a confirmação e revise o motivo e o comentário. Você também pode deixar os dois em branco.'
                                : 'Não foi possível concluir a exclusão. Tente novamente.'}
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
                                    deletion.mutate({ body: survey });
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

type DeletionSurvey = components['schemas']['DeletionSurvey'];
type Reason = NonNullable<DeletionSurvey['reason']>;
const labels = {
    '': 'Prefiro não responder',
    unused: 'Não uso mais o Followw',
    graduated: 'Concluí meu curso',
    left_unb: 'Não estudo mais na UnB',
    privacy: 'Por privacidade',
    technical: 'Tive problemas técnicos',
    other: 'Outro motivo'
} satisfies Record<Reason | '', string>;

function DeletionSurveyFields({
    value,
    onChange,
    disabled
}: {
    value: DeletionSurvey;
    onChange: (survey: DeletionSurvey) => void;
    disabled: boolean;
}) {
    return (
        <FieldSet
            disabled={disabled}
            className="ph-no-capture min-w-0 gap-3"
            aria-describedby="feedback-info"
        >
            <Field>
                <FieldLabel id="reason-label" htmlFor="reason">
                    Por que decidiu excluir seus dados? (opcional)
                </FieldLabel>
                <Select<Reason | ''>
                    disabled={disabled}
                    items={labels}
                    value={value.reason ?? ''}
                    onValueChange={(reason) => onChange({ ...value, reason: reason || null })}
                >
                    <SelectTrigger id="reason" aria-labelledby="reason-label" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="ph-no-capture">
                        {Object.entries(labels).map(([key, label]) => (
                            <SelectItem key={key} value={key}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field>
                <FieldLabel htmlFor="comment">Comentário (opcional)</FieldLabel>
                <Textarea
                    id="comment"
                    placeholder="Se quiser, conte um pouco mais sobre sua experiência no Followw."
                    rows={3}
                    maxLength={500}
                    value={value.comment ?? ''}
                    onChange={(event) => onChange({ ...value, comment: event.target.value })}
                    aria-describedby="feedback-info"
                />
                <FieldDescription id="feedback-info">
                    Sua resposta fica vinculada à sua conta após a exclusão. Não inclua senhas nem
                    dados pessoais. Limite de 500 caracteres.
                </FieldDescription>
            </Field>
        </FieldSet>
    );
}
