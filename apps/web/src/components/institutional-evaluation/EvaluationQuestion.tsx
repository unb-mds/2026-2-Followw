import type {
    EvaluationTarget,
    AnswersChange
} from '@followw/core/lib/institutional-evaluation.ts';

import { questionPrompt } from '@followw/core/lib/institutional-evaluation.ts';
import { useId, useState } from 'react';

import { Button } from '#/components/ui/button';
import { Checkbox } from '#/components/ui/checkbox';
import { Label } from '#/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { Slider } from '#/components/ui/slider';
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

const CLEAR_KEYS = ['Home', 'ArrowLeft', 'ArrowDown', 'PageDown', 'Enter', ' '];
const SLIDER_KEYS = new Set([...CLEAR_KEYS, 'End', 'ArrowRight', 'ArrowUp', 'PageUp']);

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
    const prompt = questionPrompt(question);
    const scale = ratingScale(question);
    const note = scale?.numbers.findIndex((choice) => choice.value === value) ?? -1;
    const notApplicable = scale !== undefined && value === scale.notApplicable.value;
    const label =
        question.choices.find((choice) => choice.value === value)?.label ?? 'Sem resposta';
    // nota de antes do N/A, devolvida ao desmarcá-lo
    const [remembered, setRemembered] = useState(-1);
    const shown = notApplicable ? remembered : note;
    const locked = disabled || notApplicable;
    function change(next: string) {
        onChange({ [question.field]: next });
    }
    function toggleNotApplicable(checked: boolean) {
        if (checked) {
            setRemembered(note);
            change(scale?.notApplicable.value ?? '');
        } else change(remembered >= 0 ? (scale?.numbers[remembered].value ?? '') : '');
    }
    return (
        <div className="flex flex-col gap-2 rounded-2xl bg-card p-3 text-card-foreground shadow-card ring-1 ring-foreground/8">
            <div className="flex items-center gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                    {index + 1}
                </span>
                <p id={id} className="text-sm leading-snug">
                    {prompt}
                </p>
            </div>
            {scale ? (
                <>
                    <span id={`${id}-value`} className="sr-only">
                        {note >= 0 ? `Nota ${note}` : notApplicable ? 'Não se aplica' : label}
                    </span>
                    <div className="flex items-start gap-4">
                        <div className="flex min-w-0 flex-1 flex-col">
                            <Slider
                                marks
                                min={0}
                                max={10}
                                step={1}
                                largeStep={1}
                                disabled={locked}
                                value={Math.max(0, shown)}
                                className={cn(
                                    '**:data-[slot=slider-control]:min-h-9',
                                    shown < 0 &&
                                        '**:data-[slot=slider-indicator]:invisible **:data-[slot=slider-thumb]:border-muted-foreground **:data-[slot=slider-thumb]:bg-muted'
                                )}
                                onValueChange={(next) => change(scale.numbers[next].value)}
                                onClick={(event) => {
                                    if (locked || event.detail === 0) return;
                                    // O Base UI não emite mudança quando o zero inicial é escolhido.
                                    if (note < 0) change(scale.numbers[0].value);
                                }}
                                thumbProps={{
                                    'aria-labelledby': id,
                                    'aria-describedby': `${id}-value`,
                                    'aria-valuetext':
                                        note < 0
                                            ? notApplicable
                                                ? 'Não se aplica'
                                                : 'Sem resposta'
                                            : `Nota ${note} de 10`,
                                    onKeyDown: (event) => {
                                        if (locked || !SLIDER_KEYS.has(event.key)) return;
                                        if (note < 0 && CLEAR_KEYS.includes(event.key)) {
                                            change(scale.numbers[0].value);
                                            if (event.key === 'Enter' || event.key === ' ')
                                                event.preventDefault();
                                        }
                                    }
                                }}
                            />
                            <div
                                className="flex justify-between gap-6 text-xs text-muted-foreground"
                                aria-hidden="true"
                            >
                                <span>Discordo totalmente</span>
                                <span className="text-right">Concordo totalmente</span>
                            </div>
                        </div>
                        <span
                            aria-hidden="true"
                            className={cn(
                                'flex h-9 min-w-12 items-center justify-end text-2xl font-semibold tabular-nums',
                                note >= 0 || notApplicable
                                    ? 'text-primary'
                                    : 'text-muted-foreground'
                            )}
                        >
                            {note >= 0 ? note : notApplicable ? 'N/A' : '–'}
                        </span>
                    </div>
                    <div className="flex min-h-7 items-center justify-between gap-2">
                        <Label className="w-fit cursor-pointer text-sm">
                            <Checkbox
                                aria-label={`Não se aplica: ${prompt}`}
                                checked={notApplicable}
                                disabled={disabled}
                                onCheckedChange={toggleNotApplicable}
                            />
                            Não se aplica
                        </Label>
                        {value && (
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-xs"
                                disabled={disabled}
                                aria-label={`Limpar resposta: ${prompt}`}
                                onClick={() => {
                                    setRemembered(-1);
                                    change('');
                                }}
                            >
                                Limpar
                            </Button>
                        )}
                    </div>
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
