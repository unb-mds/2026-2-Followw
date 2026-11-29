import type {
    EvaluationComment as Comment,
    EvaluationTarget,
    AnswersChange
} from '@followw/core/lib/institutional-evaluation.ts';
import type { EvaluationAnswers } from '@followw/core/queries/institutional-evaluations.ts';

import { commentInstructor, fieldValue } from '@followw/core/lib/institutional-evaluation.ts';
import { useId } from 'react';

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { Textarea } from '#/components/ui/textarea';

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
    const id = useId();
    const value = fieldValue(edits, comment.field, comment.text);
    const instructorField = comment.instructor_field;
    const general = !target && comment.label === 'Comentários gerais';
    function change(text: string) {
        const patch: EvaluationAnswers = { [comment.field]: text };
        if (target && instructorField) {
            const recipient = text
                ? commentInstructor(comment, target)
                : comment.instructor_choices?.find((choice) => choice.label === 'Nenhum')?.value;
            if (recipient !== undefined) patch[instructorField] = recipient;
        }
        onChange(patch);
    }
    return (
        <div className="flex flex-col gap-2">
            <label
                htmlFor={id}
                className={general ? 'text-lg font-semibold' : 'text-sm font-medium'}
            >
                {target ? 'Comentário opcional' : comment.label}
            </label>
            {target && (
                <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
                    {instructorField
                        ? `Esta turma permite um comentário, direcionado a ${target.instructor}. Para comentar sobre outro docente, apague este texto.`
                        : `Este comentário será direcionado a ${target.instructor}.`}
                </p>
            )}
            {general && (
                <p id={`${id}-hint`} className="text-sm text-muted-foreground">
                    Deixe outras sugestões ou observações, se desejar.
                </p>
            )}
            <Textarea
                id={id}
                rows={3}
                maxLength={600}
                disabled={disabled}
                value={value}
                aria-describedby={target || general ? `${id}-hint` : undefined}
                onChange={(event) => change(event.currentTarget.value)}
            />
            <span className="text-right text-xs text-muted-foreground tabular-nums">
                {value.length}/600
            </span>
            {!target && instructorField && (
                <div className="flex flex-col gap-2">
                    <label id={`${id}-recipient`} htmlFor={`${id}-select`} className="text-sm">
                        Docente referente ao comentário
                    </label>
                    <Select
                        disabled={disabled}
                        value={fieldValue(edits, instructorField, comment.instructor_answer)}
                        onValueChange={(next) => {
                            if (next !== null) onChange({ [instructorField]: next });
                        }}
                    >
                        <SelectTrigger
                            id={`${id}-select`}
                            aria-labelledby={`${id}-recipient`}
                            className="h-11 w-full"
                        >
                            <SelectValue placeholder="Selecione um docente" />
                        </SelectTrigger>
                        <SelectContent>
                            {comment.instructor_choices?.map((choice) => (
                                <SelectItem key={choice.value} value={choice.value}>
                                    {choice.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}
        </div>
    );
}
