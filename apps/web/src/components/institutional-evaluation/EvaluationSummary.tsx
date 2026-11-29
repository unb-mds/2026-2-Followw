import type {
    EvaluationComment as Comment,
    AnswersChange
} from '@followw/core/lib/institutional-evaluation.ts';
import type { Classroom } from '@followw/core/queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalQuestionnaire
} from '@followw/core/queries/institutional-evaluations.ts';

import { answeredQuestions, targetDetails } from '@followw/core/lib/institutional-evaluation.ts';
import { ArrowUpRight, CircleCheck } from 'lucide-react';

import { EvaluationComment } from '#/components/institutional-evaluation/EvaluationComment';
import { Button } from '#/components/ui/button';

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
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold">Resumo da avaliação</h3>
                <p className="text-sm text-muted-foreground">
                    Confira suas respostas. Selecione um docente para revisar.
                </p>
            </div>
            <div className="flex flex-col gap-3">
                {questionnaire.targets.map((target, index) => {
                    const answered = answeredQuestions(target, edits);
                    const details = targetDetails(target, classrooms);
                    return (
                        <Button
                            type="button"
                            variant="outline"
                            key={target.questions[0]?.field ?? index}
                            className="h-auto min-h-20 w-full justify-between gap-3 rounded-2xl px-4 py-3 text-left whitespace-normal"
                            onClick={() => onSelect(index)}
                            disabled={disabled}
                        >
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="font-medium">{details.label}</span>
                                <span className="text-xs font-normal text-muted-foreground">
                                    {target.instructor}
                                </span>
                            </span>
                            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                                {answered}/{target.questions.length}
                            </span>
                            {answered === target.questions.length ? (
                                <CircleCheck className="size-4 text-primary" aria-hidden="true" />
                            ) : (
                                <ArrowUpRight
                                    className="size-4 text-muted-foreground"
                                    aria-hidden="true"
                                />
                            )}
                        </Button>
                    );
                })}
            </div>
            {comments.length > 0 && (
                <div className="mt-3 flex flex-col gap-6">
                    {comments.map((comment) => (
                        <EvaluationComment
                            key={comment.field}
                            comment={comment}
                            edits={edits}
                            onChange={onChange}
                            disabled={disabled}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
