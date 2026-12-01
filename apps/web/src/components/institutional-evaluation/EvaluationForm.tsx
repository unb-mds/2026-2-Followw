import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';

import { fieldValue, updateAnswers } from '@followw/core/lib/institutional-evaluation.ts';
import { useOnline } from '@followw/core/lib/online.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useEvaluationActions } from '@followw/core/queries/institutional-evaluations.ts';
import { Link } from '@tanstack/react-router';
import { CircleCheck, Save, Send } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ConfirmActionDialog } from '#/components/ConfirmActionDialog';
import { EvaluationFields } from '#/components/institutional-evaluation/EvaluationFields';
import { usePageState } from '#/components/PageState';
import { Button, buttonVariants } from '#/components/ui/button';
import { Card } from '#/components/ui/card';
import { toast } from '#/components/ui/toast';
import { useUnsavedChangesWarning } from '#/lib/unsaved-changes';

function writeError(error: unknown) {
    if (error instanceof ApiError && typeof error.detail === 'string') return error.detail;
    return 'Não foi possível confirmar a gravação no SIGAA.';
}

function isUnconfirmed(error: unknown) {
    return !(error instanceof ApiError) || error.isServerError;
}

// Avaliação respondida ou fechada: a página precisa reler o questionário para trocar de tela.
function isGone(error: unknown) {
    return error instanceof ApiError && (error.isNotFound || error.isConflict);
}

export function EvaluationForm({
    questionnaire,
    classrooms,
    onCheck
}: {
    questionnaire: InstitutionalQuestionnaire;
    classrooms?: Classroom[];
    onCheck: () => Promise<boolean>;
}) {
    const { evaluation } = questionnaire;
    const { save, submit } = useEvaluationActions(evaluation.sigaa_id);
    const online = useOnline();
    const [edits, setEdits] = useState<EvaluationAnswers>({});
    const [checking, setChecking] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const questions = questionnaire.targets.flatMap((target) => target.questions);
    const answered = questions.filter(
        (question) => fieldValue(edits, question.field, question.answer) !== ''
    ).length;
    const complete = questions.length > 0 && answered === questions.length;
    const hasEdits = Object.keys(edits).length > 0;
    const progress =
        submit.data || questions.length === 0 ? null : (answered / questions.length) * 100;
    const [, setProgress] = usePageState('progress', null);
    // o header da página mostra o andamento
    useEffect(() => {
        setProgress(progress);
        return () => setProgress(null);
    }, [progress, setProgress]);
    const status = hasEdits ? 'Alterações ainda não salvas' : '';
    const blocker = useUnsavedChangesWarning(hasEdits && !submit.data);
    const pending = save.isPending || submit.isPending || checking;
    const uncertain = submit.isError && isUnconfirmed(submit.error);
    const disabled = !online || pending || uncertain;
    const request = {
        params: { path: { evaluation_id: evaluation.sigaa_id } },
        body: { answers: edits }
    };

    function change(patch: EvaluationAnswers) {
        setEdits((previous) => updateAnswers(questionnaire, previous, patch));
    }

    async function check() {
        setChecking(true);
        try {
            if (await onCheck()) submit.reset();
        } finally {
            setChecking(false);
        }
    }

    if (submit.data) {
        return (
            <Card className="mx-auto max-w-3xl items-start gap-3 p-5">
                <div className="flex items-start gap-3">
                    <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                        <h2 className="font-semibold">Avaliação enviada</h2>
                        <output className="text-sm text-muted-foreground">
                            {submit.data.confirmation}
                        </output>
                    </div>
                </div>
                <Link
                    to="/avaliacao-institucional"
                    search={{ view: 'list' }}
                    className={buttonVariants({ variant: 'outline' })}
                >
                    Voltar às avaliações
                </Link>
            </Card>
        );
    }

    const error = submit.error;
    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
            <EvaluationFields
                questionnaire={questionnaire}
                classrooms={classrooms}
                edits={edits}
                onChange={change}
                disabled={pending}
            />

            <div className="flex flex-col gap-3">
                {error && (
                    <p role="alert" className="text-sm text-destructive">
                        {writeError(error)}
                    </p>
                )}
                {uncertain && (
                    <Button
                        type="button"
                        variant="outline"
                        disabled={pending || !online}
                        onClick={() => void check()}
                    >
                        {checking ? 'Consultando...' : 'Consultar situação no SIGAA'}
                    </Button>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <output className="flex w-full flex-col text-sm text-muted-foreground sm:w-auto">
                        <span className="font-medium text-foreground">
                            {answered} de {questions.length} respostas
                        </span>
                        {status && <span>{status}</span>}
                    </output>
                    <div className="ml-auto flex flex-wrap justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={disabled || !hasEdits}
                            onClick={() => {
                                submit.reset();
                                save.mutate(request, {
                                    onSuccess: () => {
                                        setEdits({});
                                        toast.add({
                                            type: 'success',
                                            title: 'Rascunho salvo',
                                            description: 'Suas respostas já estão no SIGAA.'
                                        });
                                    },
                                    onError: (failure) => {
                                        toast.add({
                                            type: 'error',
                                            title: 'Não foi possível salvar o rascunho',
                                            description: writeError(failure)
                                        });
                                        if (isGone(failure)) void onCheck();
                                    }
                                });
                            }}
                        >
                            <Save aria-hidden="true" />
                            {save.isPending ? 'Salvando...' : 'Salvar rascunho'}
                        </Button>
                        <Button
                            type="button"
                            disabled={disabled || !complete}
                            onClick={() => setConfirming(true)}
                        >
                            <Send aria-hidden="true" />
                            {submit.isPending ? 'Enviando...' : 'Enviar avaliação'}
                        </Button>
                    </div>
                </div>
            </div>
            <ConfirmActionDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Enviar avaliação?"
                description="Depois de enviada, a avaliação não poderá mais ser editada."
                confirmLabel="Confirmar envio"
                disabled={disabled}
                onConfirm={() => {
                    save.reset();
                    submit.mutate(request, {
                        onError: (failure) => {
                            if (isGone(failure)) void onCheck();
                        }
                    });
                }}
            />
            <ConfirmActionDialog
                open={blocker.status === 'blocked'}
                // o diálogo chama onOpenChange antes de onConfirm: adia o reset para o proceed valer
                onOpenChange={(open) => {
                    if (!open) queueMicrotask(() => blocker.reset?.());
                }}
                title="Sair sem salvar?"
                description="As respostas que ainda não foram salvas como rascunho serão perdidas."
                confirmLabel="Sair"
                destructive
                onConfirm={() => blocker.proceed?.()}
            />
        </div>
    );
}
