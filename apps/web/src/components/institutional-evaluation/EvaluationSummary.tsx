import type {
    EvaluationComment as Comment,
    AnswersChange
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
import { CircleCheck, Pencil } from 'lucide-react';

import { EvaluationComment } from '#/components/institutional-evaluation/EvaluationComment';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger
} from '#/components/ui/accordion';
import { Button } from '#/components/ui/button';
import { cn } from '#/lib/shadcn';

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
                    Confira suas respostas. Abra um docente para revisar ou editar.
                </p>
            </div>
            <Accordion multiple className="gap-3" render={<ul />}>
                {questionnaire.targets.map((target, index) => {
                    const answered = answeredQuestions(target, edits);
                    const details = targetDetails(target, classrooms);
                    return (
                        <AccordionItem
                            key={target.questions[0]?.field ?? index}
                            value={String(index)}
                            render={<li />}
                            className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-card ring-1 ring-foreground/8 not-last:border-b-0"
                        >
                            <AccordionTrigger className="items-center gap-3 rounded-none px-3 py-3 hover:bg-primary/5 hover:no-underline focus-visible:ring-inset">
                                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="font-medium">{target.instructor}</span>
                                    <span className="text-xs font-normal text-muted-foreground">
                                        {details.title}
                                    </span>
                                </span>
                                <span className="shrink-0 text-sm font-normal text-muted-foreground tabular-nums">
                                    {answered}/{target.questions.length}
                                </span>
                                {answered === target.questions.length && (
                                    <CircleCheck
                                        className="size-4 shrink-0 text-primary"
                                        aria-hidden="true"
                                    />
                                )}
                            </AccordionTrigger>
                            <AccordionContent className="pb-0">
                                <div className="flex flex-col gap-1.5 border-t border-border p-3">
                                    <ul className="flex flex-col gap-1.5">
                                        {target.questions.map((question, position) => {
                                            const label = answerLabel(question, edits);
                                            return (
                                                <li
                                                    key={question.field}
                                                    className="flex items-center gap-2.5 rounded-xl bg-muted/50 px-2.5 py-1.5"
                                                >
                                                    <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                                                        {position + 1}
                                                    </span>
                                                    <span className="min-w-0 flex-1 text-xs leading-snug">
                                                        {questionPrompt(question)}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'max-w-1/3 shrink-0 text-right tabular-nums',
                                                            label
                                                                ? 'text-sm font-semibold text-primary'
                                                                : 'text-xs text-muted-foreground'
                                                        )}
                                                    >
                                                        {label ?? 'Sem resposta'}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="mt-1 w-full"
                                        aria-label={`Editar respostas: ${details.title} · ${target.instructor}`}
                                        onClick={() => onSelect(index)}
                                        disabled={disabled}
                                    >
                                        <Pencil aria-hidden="true" />
                                        Editar respostas
                                    </Button>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    );
                })}
            </Accordion>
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
