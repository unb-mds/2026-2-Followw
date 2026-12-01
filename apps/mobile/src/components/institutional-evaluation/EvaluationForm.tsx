import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';

import { fieldValue, updateAnswers } from '@followw/core/lib/institutional-evaluation.ts';
import { useOnline } from '@followw/core/lib/online.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useEvaluationActions } from '@followw/core/queries/institutional-evaluations.ts';
import { useRouter } from 'expo-router';
import { CircleCheck, Save, Send } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ConfirmActionDialog } from '@/components/ConfirmActionDialog';
import { EvaluationFields } from '@/components/institutional-evaluation/EvaluationFields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useUnsavedChangesWarning } from '@/lib/unsaved-changes';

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
    onCheck,
    onProgress,
    onScrollToTop
}: {
    questionnaire: InstitutionalQuestionnaire;
    classrooms?: Classroom[];
    onCheck: () => Promise<boolean>;
    // andamento de 0 a 100, ou nulo quando não há o que medir; o header da tela o mostra
    onProgress?: (progress: number | null) => void;
    onScrollToTop?: () => void;
}) {
    const router = useRouter();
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
    useEffect(() => {
        onProgress?.(progress);
        return () => onProgress?.(null);
    }, [progress, onProgress]);
    const leaving = useUnsavedChangesWarning(hasEdits && !submit.data);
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
            <Card className="items-start gap-3 p-5">
                <View className="flex-row items-start gap-3">
                    <Icon as={CircleCheck} className="mt-0.5 size-5 shrink-0 text-primary" />
                    <View className="min-w-0 flex-1">
                        <Text role="heading" aria-level={2} className="font-semibold">
                            Avaliação enviada
                        </Text>
                        <Text className="text-sm text-muted-foreground">
                            {submit.data.confirmation}
                        </Text>
                    </View>
                </View>
                <Button variant="outline" onPress={() => router.replace('/')}>
                    <Text>Voltar para o início</Text>
                </Button>
            </Card>
        );
    }

    const error = submit.error;
    return (
        <View className="gap-4">
            <EvaluationFields
                questionnaire={questionnaire}
                classrooms={classrooms}
                edits={edits}
                onChange={change}
                onScrollToTop={onScrollToTop}
                disabled={pending}
            />

            <View className="gap-3">
                {error && (
                    <Text role="alert" className="text-sm text-destructive">
                        {writeError(error)}
                    </Text>
                )}
                {uncertain && (
                    <Button
                        variant="outline"
                        disabled={pending || !online}
                        onPress={() => void check()}
                    >
                        <Text>{checking ? 'Consultando...' : 'Consultar situação no SIGAA'}</Text>
                    </Button>
                )}
                <View className="gap-3">
                    <View accessibilityLiveRegion="polite">
                        <Text className="text-sm font-medium">
                            {answered} de {questions.length} respostas
                        </Text>
                        {hasEdits && (
                            <Text className="text-sm text-muted-foreground">
                                Alterações ainda não salvas
                            </Text>
                        )}
                    </View>
                    <View className="flex-row flex-wrap justify-end gap-2">
                        <Button
                            variant="outline"
                            disabled={disabled || !hasEdits}
                            onPress={() => {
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
                            <Icon as={Save} className="size-4" />
                            <Text>{save.isPending ? 'Salvando...' : 'Salvar rascunho'}</Text>
                        </Button>
                        <Button
                            disabled={disabled || !complete}
                            onPress={() => setConfirming(true)}
                        >
                            <Icon as={Send} className="size-4 text-primary-foreground" />
                            <Text>{submit.isPending ? 'Enviando...' : 'Enviar avaliação'}</Text>
                        </Button>
                    </View>
                </View>
            </View>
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
                open={leaving.blocked}
                onOpenChange={(open) => {
                    if (!open) leaving.reset();
                }}
                title="Sair sem salvar?"
                description="As respostas que ainda não foram salvas como rascunho serão perdidas."
                confirmLabel="Sair"
                destructive
                onConfirm={leaving.proceed}
            />
        </View>
    );
}
