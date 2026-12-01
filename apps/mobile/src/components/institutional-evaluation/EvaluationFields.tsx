import type { AnswersChange } from '@followw/core/lib/institutional-evaluation.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';

import {
    answeredQuestions,
    commentTargets,
    fieldValue,
    targetDetails
} from '@followw/core/lib/institutional-evaluation.ts';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { EvaluationComment } from '@/components/institutional-evaluation/EvaluationComment';
import { EvaluationQuestion } from '@/components/institutional-evaluation/EvaluationQuestion';
import { EvaluationSummary } from '@/components/institutional-evaluation/EvaluationSummary';
import { PersonPhoto } from '@/components/PersonPhoto';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const EMPTY_CLASSROOMS: Classroom[] = [];

export function EvaluationFields({
    questionnaire,
    classrooms = EMPTY_CLASSROOMS,
    edits,
    onChange,
    onScrollToTop,
    disabled
}: {
    questionnaire: InstitutionalQuestionnaire;
    classrooms?: Classroom[];
    edits: EvaluationAnswers;
    onChange: AnswersChange;
    onScrollToTop?: () => void;
    disabled: boolean;
}) {
    const [page, setPage] = useState(0);
    const target = questionnaire.targets[page];
    const total = questionnaire.targets.length;
    const details = target ? targetDetails(target, classrooms) : undefined;
    const comments = questionnaire.comments.map((comment) => ({
        comment,
        targets: commentTargets(comment, questionnaire.targets)
    }));

    // Baixa as fotos de todos os docentes de antemão, para a troca de página não esperar a rede.
    const photoKey = questionnaire.targets
        .map((item) => targetDetails(item, classrooms).photo)
        .filter(Boolean)
        .join('\n');
    useEffect(() => {
        for (const src of photoKey.split('\n')) {
            if (src) void Promise.resolve(Image.prefetch(src)).catch(() => false);
        }
    }, [photoKey]);

    function navigate(next: number) {
        const destination = questionnaire.targets[next];
        // Só volta ao topo em página ainda sem respostas; com respostas, mantém a posição.
        if (!destination || answeredQuestions(destination, edits) === 0) onScrollToTop?.();
        setPage(next);
    }

    // Os indicadores são informativos; em listas longas, a janela acompanha a etapa atual.
    const start = Math.max(0, Math.min(page - 3, total - 6));
    const positions = Array.from({ length: Math.min(total + 1, 7) }, (_, index) => start + index);
    return (
        <View accessibilityLabel="Preenchimento da avaliação" className="gap-5">
            <View
                accessible
                accessibilityLabel={
                    target
                        ? `Docente ${page + 1} de ${total}: ${target.instructor}`
                        : 'Resumo da avaliação'
                }
            >
                {target && details ? (
                    <View className="flex-row items-start gap-4">
                        <PersonPhoto src={details.photo} size="lg" />
                        <View className="min-w-0 flex-1 gap-1">
                            <Text
                                role="heading"
                                aria-level={3}
                                className="text-lg leading-snug font-semibold"
                            >
                                {target.instructor}
                            </Text>
                            {details.subject && (
                                <Text className="text-sm leading-relaxed">{details.subject}</Text>
                            )}
                            <Text className="text-xs text-muted-foreground">{details.label}</Text>
                        </View>
                    </View>
                ) : null}
            </View>
            {target ? (
                <View
                    pointerEvents={disabled ? 'none' : 'auto'}
                    className={cn('gap-5', disabled && 'opacity-70')}
                >
                    <View className="gap-2">
                        {target.questions.map((question, index) => (
                            <EvaluationQuestion
                                key={question.field}
                                question={question}
                                index={index}
                                value={fieldValue(edits, question.field, question.answer)}
                                onChange={onChange}
                                disabled={disabled}
                            />
                        ))}
                    </View>
                    {comments
                        .filter((item) => item.targets.includes(target))
                        .map(({ comment }) => (
                            <View key={comment.field} className="px-3 pt-1">
                                <EvaluationComment
                                    comment={comment}
                                    target={target}
                                    edits={edits}
                                    onChange={onChange}
                                    disabled={disabled}
                                />
                            </View>
                        ))}
                </View>
            ) : (
                <EvaluationSummary
                    questionnaire={questionnaire}
                    classrooms={classrooms}
                    comments={comments
                        .filter((item) => item.targets.length === 0)
                        .map((item) => item.comment)}
                    edits={edits}
                    onChange={onChange}
                    onSelect={navigate}
                    disabled={disabled}
                />
            )}
            <View
                accessibilityLabel="Etapas da avaliação"
                className="flex-row items-center justify-between gap-3 border-t border-border pt-4"
            >
                <Button
                    variant="outline"
                    className="size-11 rounded-full"
                    accessibilityLabel="Docente anterior"
                    disabled={disabled || page === 0}
                    onPress={() => navigate(page - 1)}
                >
                    <Icon as={ArrowLeft} className="size-5" />
                </Button>
                <View className="min-w-0 items-center gap-2">
                    <Text className="text-xs text-muted-foreground" aria-live="polite">
                        {target ? `Docente ${page + 1} de ${total}` : 'Resumo'}
                    </Text>
                    <View className="flex-row items-center gap-1.5" aria-hidden>
                        {start > 0 && <Text className="text-xs text-muted-foreground">…</Text>}
                        {positions.map((index) => (
                            <View
                                key={index}
                                className={cn(
                                    'h-1.5 rounded-full',
                                    page === index ? 'w-5 bg-primary' : 'w-1.5 bg-primary/20'
                                )}
                            />
                        ))}
                        {(positions.at(-1) ?? 0) < total && (
                            <Text className="text-xs text-muted-foreground">…</Text>
                        )}
                    </View>
                </View>
                <Button
                    className="size-11 rounded-full"
                    accessibilityLabel={
                        page === total - 1 ? 'Ver resumo da avaliação' : 'Próximo docente'
                    }
                    disabled={disabled || page >= total}
                    onPress={() => navigate(page + 1)}
                >
                    <Icon as={ArrowRight} className="size-5 text-primary-foreground" />
                </Button>
            </View>
        </View>
    );
}
