import type {
    AnswersChange,
    EvaluationComment as Comment
} from '@followw/core/lib/institutional-evaluation.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';

import {
    answerLabel,
    answeredQuestions,
    questionPrompt,
    targetDetails
} from '@followw/core/lib/institutional-evaluation.ts';
import { CircleCheck, Pencil } from 'lucide-react-native';
import { View } from 'react-native';

import { EvaluationComment } from '@/components/institutional-evaluation/EvaluationComment';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export function EvaluationSummary({
    questionnaire,
    classrooms,
    comments,
    edits,
    onChange,
    onSelect,
    disabled
}: {
    questionnaire: InstitutionalQuestionnaire;
    classrooms: Classroom[];
    comments: Comment[];
    edits: EvaluationAnswers;
    onChange: AnswersChange;
    onSelect: (index: number) => void;
    disabled: boolean;
}) {
    return (
        <View className="gap-5">
            <View className="gap-1">
                <Text role="heading" aria-level={3} className="text-lg font-semibold">
                    Resumo da avaliação
                </Text>
                <Text className="text-sm text-muted-foreground">
                    Confira suas respostas. Abra um docente para revisar ou editar.
                </Text>
            </View>
            <Accordion type="multiple">
                <View className="gap-3">
                    {questionnaire.targets.map((target, index) => {
                        const answered = answeredQuestions(target, edits);
                        const details = targetDetails(target, classrooms);
                        return (
                            <AccordionItem
                                key={target.questions[0]?.field ?? index}
                                value={String(index)}
                                className="overflow-hidden rounded-2xl border border-foreground/8 bg-card shadow-card"
                            >
                                <AccordionTrigger className="items-center gap-3 rounded-none px-3 py-3 active:bg-primary/5">
                                    <View className="min-w-0 flex-1 gap-0.5">
                                        <Text className="font-medium">{target.instructor}</Text>
                                        <Text className="text-xs font-normal text-muted-foreground">
                                            {details.title}
                                        </Text>
                                    </View>
                                    <Text className="shrink-0 text-sm font-normal text-muted-foreground tabular-nums">
                                        {answered}/{target.questions.length}
                                    </Text>
                                    {answered === target.questions.length && (
                                        <Icon
                                            as={CircleCheck}
                                            className="size-4 shrink-0 text-primary"
                                        />
                                    )}
                                </AccordionTrigger>
                                <AccordionContent className="pb-0">
                                    <View className="gap-1.5 border-t border-border p-3">
                                        {target.questions.map((question, position) => {
                                            const label = answerLabel(question, edits);
                                            return (
                                                <View
                                                    key={question.field}
                                                    className="flex-row items-center gap-2.5 rounded-xl bg-muted/50 px-2.5 py-1.5"
                                                >
                                                    <View className="size-5 shrink-0 items-center justify-center rounded-md bg-primary/10">
                                                        <Text className="text-xs font-semibold text-primary tabular-nums">
                                                            {position + 1}
                                                        </Text>
                                                    </View>
                                                    <Text className="min-w-0 flex-1 text-xs leading-snug">
                                                        {questionPrompt(question)}
                                                    </Text>
                                                    <Text
                                                        className={cn(
                                                            'max-w-1/3 shrink-0 text-right tabular-nums',
                                                            label
                                                                ? 'text-sm font-semibold text-primary'
                                                                : 'text-xs text-muted-foreground'
                                                        )}
                                                    >
                                                        {label ?? 'Sem resposta'}
                                                    </Text>
                                                </View>
                                            );
                                        })}
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="mt-1 w-full"
                                            accessibilityLabel={`Editar respostas: ${details.title} · ${target.instructor}`}
                                            onPress={() => onSelect(index)}
                                            disabled={disabled}
                                        >
                                            <Icon as={Pencil} className="size-3.5" />
                                            <Text>Editar respostas</Text>
                                        </Button>
                                    </View>
                                </AccordionContent>
                            </AccordionItem>
                        );
                    })}
                </View>
            </Accordion>
            {comments.length > 0 && (
                <View className="mt-3 gap-6">
                    {comments.map((comment) => (
                        <EvaluationComment
                            key={comment.field}
                            comment={comment}
                            edits={edits}
                            onChange={onChange}
                            disabled={disabled}
                        />
                    ))}
                </View>
            )}
        </View>
    );
}
