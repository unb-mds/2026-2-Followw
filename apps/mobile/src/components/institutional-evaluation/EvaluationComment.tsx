import type {
    AnswersChange,
    EvaluationComment as Comment,
    EvaluationTarget
} from '@followw/core/lib/institutional-evaluation.ts';
import type { EvaluationAnswers } from '@followw/core/queries/institutional-evaluations.ts';

import { commentRecipient, fieldValue } from '@followw/core/lib/institutional-evaluation.ts';
import { View } from 'react-native';

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export function EvaluationComment({
    comment,
    target,
    edits,
    onChange,
    disabled
}: {
    comment: Comment;
    target?: EvaluationTarget;
    edits: EvaluationAnswers;
    onChange: AnswersChange;
    disabled: boolean;
}) {
    const value = fieldValue(edits, comment.field, comment.text);
    const instructorField = comment.instructor_field;
    const general = !target && comment.label === 'Comentários gerais';
    const label = target ? 'Comentário opcional' : comment.label;

    function change(text: string) {
        const patch: EvaluationAnswers = { [comment.field]: text };
        const recipient = commentRecipient(comment);
        if (target && instructorField && recipient !== undefined)
            patch[instructorField] = recipient;
        onChange(patch);
    }

    return (
        <View className="gap-2">
            <Text
                role="heading"
                aria-level={3}
                className={cn(general ? 'text-lg font-semibold' : 'text-sm font-medium')}
            >
                {label}
            </Text>
            {target && (
                <Text className="text-xs leading-relaxed text-muted-foreground">
                    {instructorField
                        ? 'Este comentário será compartilhado para todos os docentes da turma.'
                        : `Este comentário será direcionado a ${target.instructor}.`}
                </Text>
            )}
            {general && (
                <Text className="text-sm text-muted-foreground">
                    Deixe outras sugestões ou observações, se desejar.
                </Text>
            )}
            <Textarea
                accessibilityLabel={label}
                numberOfLines={3}
                maxLength={600}
                editable={!disabled}
                value={value}
                onChangeText={change}
            />
            <Text className="text-right text-xs text-muted-foreground tabular-nums">
                {value.length}/600
            </Text>
            {!target && instructorField && (
                <View className="gap-2">
                    <Text className="text-sm">Docente referente ao comentário</Text>
                    <Select
                        value={fieldValue(edits, instructorField, comment.instructor_answer)}
                        items={comment.instructor_choices ?? []}
                        onValueChange={(next) => onChange({ [instructorField]: next })}
                    >
                        <SelectTrigger
                            accessibilityLabel="Docente referente ao comentário"
                            disabled={disabled}
                            className="h-11 self-stretch"
                        >
                            <SelectValue placeholder="Selecione um docente" />
                        </SelectTrigger>
                        <SelectContent title="Docente referente ao comentário">
                            {comment.instructor_choices?.map((choice) => (
                                <SelectItem key={choice.value} value={choice.value}>
                                    {choice.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </View>
            )}
        </View>
    );
}
