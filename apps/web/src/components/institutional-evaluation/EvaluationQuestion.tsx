import type {
    EvaluationTarget,
    AnswersChange
} from '@followw/core/lib/institutional-evaluation.ts';

import { Annoyed, Frown, Laugh, Meh, Smile } from 'lucide-react';
import { useId } from 'react';

import { Button } from '#/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { cn } from '#/lib/shadcn';

type Question = EvaluationTarget['questions'][number];

function ratingScale(question: Question) {
    const numbers = question.choices.filter((choice) => /^(?:[0-9]|10)$/.test(choice.label));
    const notApplicable = question.choices.filter((choice) => choice.label === 'N/A');
    const sorted = numbers.toSorted((a, b) => Number(a.label) - Number(b.label));
    if (
        sorted.length !== 11 ||
        sorted.some((choice, index) => Number(choice.label) !== index) ||
        notApplicable.length !== 1 ||
        question.choices.length !== 12 ||
        new Set(question.choices.map((choice) => choice.value)).size !== 12
    )
        return undefined;
    return { numbers: sorted, notApplicable: notApplicable[0] };
}

const MOODS = [
    { label: 'Péssimo', icon: Frown, notes: [0, 1, 2] },
    { label: 'Ruim', icon: Annoyed, notes: [3, 4] },
    { label: 'Regular', icon: Meh, notes: [5, 6] },
    { label: 'Bom', icon: Smile, notes: [7, 8] },
    { label: 'Ótimo', icon: Laugh, notes: [9, 10] }
];

export function EvaluationQuestion({
    question,
    index,
    value,
    onChange,
    disabled
}: {
    question: Question;
    index: number;
    value: string;
    onChange: AnswersChange;
    disabled: boolean;
}) {
    const id = useId();
    const prompt = question.prompt.replace(/^\s*(?:\d+(?:\.\d+)+\.?|\d+[.)])\s+/u, '');
    const scale = ratingScale(question);
    const note = scale?.numbers.findIndex((choice) => choice.value === value) ?? -1;
    const mood = MOODS.find((item) => item.notes.includes(note));
    const notApplicable = scale !== undefined && value === scale.notApplicable.value;
    function change(next: string) {
        onChange({ [question.field]: next });
    }
    return (
        <div className="flex flex-col gap-3 rounded-2xl border border-border p-3">
            <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {String(index + 1).padStart(2, '0')}
                </span>
                {scale && (
                    <div className="flex items-center gap-3">
                        <output
                            aria-label={`Resposta: ${prompt}`}
                            className={cn(
                                'text-sm font-semibold tabular-nums',
                                value ? 'text-primary' : 'text-muted-foreground'
                            )}
                        >
                            {note >= 0 ? `Nota ${note}` : notApplicable ? 'N/A' : 'Sem resposta'}
                        </output>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-xs"
                            disabled={disabled || !value}
                            aria-label={`Limpar resposta: ${prompt}`}
                            onClick={() => change('')}
                        >
                            Limpar
                        </Button>
                    </div>
                )}
            </div>
            <p id={id} className="text-base leading-relaxed">
                {prompt}
            </p>
            {scale ? (
                <>
                    <fieldset
                        aria-labelledby={id}
                        className="grid min-w-0 grid-cols-5 gap-1.5 sm:gap-2"
                    >
                        {MOODS.map((item) => {
                            const selected = item === mood;
                            return (
                                <Button
                                    key={item.label}
                                    type="button"
                                    variant={selected ? 'default' : 'outline'}
                                    className="h-auto min-w-0 flex-col gap-1.5 rounded-xl px-0.5 py-3 text-xs"
                                    aria-pressed={selected}
                                    aria-label={`${item.label}: ${prompt}`}
                                    disabled={disabled}
                                    onClick={() =>
                                        change(selected ? '' : scale.numbers[item.notes[0]].value)
                                    }
                                >
                                    <item.icon className="size-6" aria-hidden="true" />
                                    {item.label}
                                </Button>
                            );
                        })}
                    </fieldset>
                    {mood && (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm text-muted-foreground">Qual nota?</span>
                            {mood.notes.map((item) => (
                                <Button
                                    key={item}
                                    type="button"
                                    variant={item === note ? 'default' : 'outline'}
                                    className="h-9 min-w-10 rounded-lg tabular-nums"
                                    aria-pressed={item === note}
                                    aria-label={`Nota ${item}: ${prompt}`}
                                    disabled={disabled}
                                    onClick={() => change(scale.numbers[item].value)}
                                >
                                    {item}
                                </Button>
                            ))}
                        </div>
                    )}
                    <Button
                        type="button"
                        variant={notApplicable ? 'secondary' : 'outline'}
                        className={cn(
                            'h-9 w-fit rounded-xl text-xs',
                            !notApplicable && 'border-dashed bg-transparent'
                        )}
                        aria-pressed={notApplicable}
                        aria-label={`N/A — Não se aplica: ${prompt}`}
                        disabled={disabled}
                        onClick={() => change(notApplicable ? '' : scale.notApplicable.value)}
                    >
                        N/A — Não se aplica
                    </Button>
                </>
            ) : (
                <Select
                    value={value}
                    onValueChange={(next) => change(next ?? '')}
                    disabled={disabled}
                >
                    <SelectTrigger aria-labelledby={id} className="h-11 w-full sm:w-48">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="">Sem resposta</SelectItem>
                        {question.choices.map((choice) => (
                            <SelectItem key={choice.value} value={choice.value}>
                                {choice.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
        </div>
    );
}
