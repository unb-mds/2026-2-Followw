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
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { EvaluationComment } from '#/components/institutional-evaluation/EvaluationComment';
import { EvaluationQuestion } from '#/components/institutional-evaluation/EvaluationQuestion';
import { EvaluationSummary } from '#/components/institutional-evaluation/EvaluationSummary';
import { Button } from '#/components/ui/button';
import { FieldSet } from '#/components/ui/field';
import { PersonPhoto } from '#/components/ui/person-photo';
import { cn } from '#/lib/shadcn';

const EMPTY_CLASSROOMS: Classroom[] = [];

export function EvaluationFields({
    questionnaire,
    classrooms = EMPTY_CLASSROOMS,
    edits,
    onChange,
    disabled
}: {
    questionnaire: InstitutionalQuestionnaire;
    classrooms?: Classroom[];
    edits: EvaluationAnswers;
    onChange: AnswersChange;
    disabled: boolean;
}) {
    const [page, setPage] = useState(0);
    const heading = useRef<HTMLElement>(null);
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
            if (src) document.createElement('img').src = src;
        }
    }, [photoKey]);

    const arrival = useRef<{ page: number; scrollToTop: boolean } | null>(null);
    useEffect(() => {
        if (arrival.current?.page !== page) return;
        // Só volta ao topo em página ainda sem respostas; com respostas, mantém a posição.
        if (arrival.current.scrollToTop) window.scrollTo({ top: 0 });
        heading.current?.focus({ preventScroll: true });
        arrival.current = null;
    }, [page]);
    function navigate(next: number) {
        const destination = questionnaire.targets[next];
        arrival.current = {
            page: next,
            scrollToTop: !destination || answeredQuestions(destination, edits) === 0
        };
        setPage(next);
    }
    // Os indicadores são informativos; em listas longas, a janela acompanha a etapa atual.
    const start = Math.max(0, Math.min(page - 3, total - 6));
    const positions = Array.from({ length: Math.min(total + 1, 7) }, (_, index) => start + index);
    return (
        <section aria-label="Preenchimento da avaliação" className="flex flex-col gap-5">
            <header
                ref={heading}
                tabIndex={-1}
                className={cn('outline-none', !target && 'sr-only')}
                aria-label={
                    target
                        ? `Docente ${page + 1} de ${total}: ${target.instructor}`
                        : 'Resumo da avaliação'
                }
            >
                {target && details ? (
                    <div className="flex items-start gap-4">
                        <PersonPhoto src={details.photo} size="lg" />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <h3 className="text-lg leading-snug font-semibold">
                                {target.instructor}
                            </h3>
                            {details.subject && (
                                <p className="text-sm leading-relaxed">{details.subject}</p>
                            )}
                            <p className="text-xs text-muted-foreground">{details.label}</p>
                        </div>
                    </div>
                ) : null}
            </header>
            {target ? (
                <FieldSet
                    disabled={disabled}
                    aria-label="Respostas da avaliação"
                    className="min-w-0 gap-5 disabled:opacity-70"
                >
                    <div className="flex flex-col gap-2">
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
                    </div>
                    {comments
                        .filter((item) => item.targets.includes(target))
                        .map(({ comment }) => (
                            <div key={comment.field} className="px-3 pt-1">
                                <EvaluationComment
                                    comment={comment}
                                    target={target}
                                    edits={edits}
                                    onChange={onChange}
                                    disabled={disabled}
                                />
                            </div>
                        ))}
                </FieldSet>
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
            <nav
                aria-label="Etapas da avaliação"
                className="flex items-center justify-between gap-3 border-t pt-4"
            >
                <Button
                    type="button"
                    variant="outline"
                    className="size-11 rounded-full"
                    aria-label="Docente anterior"
                    disabled={disabled || page === 0}
                    onClick={() => navigate(page - 1)}
                >
                    <ArrowLeft className="size-5" aria-hidden="true" />
                </Button>
                <div className="flex min-w-0 flex-col items-center gap-2">
                    <span
                        className="text-xs text-muted-foreground"
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        {target ? `Docente ${page + 1} de ${total}` : 'Resumo'}
                    </span>
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                        {start > 0 && <span className="text-xs text-muted-foreground">…</span>}
                        {positions.map((index) => (
                            <span
                                key={index}
                                className={cn(
                                    'h-1.5 rounded-full',
                                    page === index ? 'w-5 bg-primary' : 'w-1.5 bg-primary/20'
                                )}
                            />
                        ))}
                        {(positions.at(-1) ?? 0) < total && (
                            <span className="text-xs text-muted-foreground">…</span>
                        )}
                    </div>
                </div>
                <Button
                    type="button"
                    className="size-11 rounded-full"
                    aria-label={page === total - 1 ? 'Ver resumo da avaliação' : 'Próximo docente'}
                    disabled={disabled || page >= total}
                    onClick={() => navigate(page + 1)}
                >
                    <ArrowRight className="size-5" aria-hidden="true" />
                </Button>
            </nav>
        </section>
    );
}
