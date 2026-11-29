import type {
    EvaluationTarget,
    AnswersChange
} from '@followw/core/lib/institutional-evaluation.ts';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useId, useState } from 'react';

import { Button } from '#/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { Slider } from '#/components/ui/slider';
import { ease } from '#/lib/motion';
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

function RatingBubble({
    value,
    dragging,
    interaction
}: {
    value: number;
    dragging: boolean;
    interaction: { sequence: number; visible: boolean };
}) {
    const [display, setDisplay] = useState({ dragging, interaction, visible: false });
    if (display.dragging !== dragging || display.interaction !== interaction)
        setDisplay({
            dragging,
            interaction,
            visible:
                interaction !== display.interaction
                    ? interaction.visible
                    : dragging || display.visible
        });
    useEffect(() => {
        if (display.dragging || !display.visible) return undefined;
        const timer = setTimeout(
            () => setDisplay((previous) => ({ ...previous, visible: false })),
            1200
        );
        return () => clearTimeout(timer);
    }, [display]);
    return (
        <AnimatePresence initial={false}>
            {display.visible && (
                <m.span
                    key="value"
                    initial={false}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.4, ease }}
                    data-slot="slider-value-bubble"
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-sm font-semibold text-foreground tabular-nums"
                >
                    {value}
                </m.span>
            )}
        </AnimatePresence>
    );
}

export function EvaluationQuestion({
    question,
    value,
    onChange,
    disabled
}: {
    question: Question;
    value: string;
    onChange: AnswersChange;
    disabled: boolean;
}) {
    const id = useId();
    const prompt = question.prompt.replace(/^\s*(?:\d+(?:\.\d+)+\.?|\d+[.)])\s+/u, '');
    const scale = ratingScale(question);
    const numeric = scale?.numbers.findIndex((choice) => choice.value === value) ?? -1;
    const [interaction, setInteraction] = useState({ sequence: 0, visible: false });
    function showValue(visible = true) {
        setInteraction((previous) => ({ sequence: previous.sequence + 1, visible }));
    }
    function change(next: string) {
        showValue(false);
        onChange({ [question.field]: next });
    }
    const label =
        question.choices.find((choice) => choice.value === value)?.label ?? 'Sem resposta';
    return (
        <div className="flex flex-col gap-2 rounded-2xl border border-border p-3">
            <p id={id} className="text-base leading-relaxed">
                {prompt}
            </p>
            {scale ? (
                <>
                    <span id={`${id}-value`} className="sr-only">
                        {numeric >= 0
                            ? `Nota ${numeric}`
                            : label === 'N/A'
                              ? 'Não se aplica'
                              : label}
                    </span>
                    <div className="pt-2">
                        <Slider
                            min={0}
                            max={10}
                            step={1}
                            largeStep={1}
                            disabled={disabled}
                            value={Math.max(0, numeric)}
                            className={cn(
                                numeric < 0 &&
                                    '[&_[data-slot=slider-indicator]]:invisible [&_[data-slot=slider-thumb]]:border-muted-foreground [&_[data-slot=slider-thumb]]:bg-muted'
                            )}
                            onValueChange={(next) => {
                                onChange({ [question.field]: scale.numbers[next].value });
                                showValue();
                            }}
                            onValueCommitted={() => showValue()}
                            onClick={(event) => {
                                if (disabled || event.detail === 0) return;
                                // O Base UI não emite mudança quando o zero inicial é escolhido.
                                if (numeric < 0)
                                    onChange({ [question.field]: scale.numbers[0].value });
                                showValue();
                            }}
                            thumbProps={{
                                render: (props, { dragging }) => (
                                    <div {...props}>
                                        {props.children}
                                        <RatingBubble
                                            value={Math.max(0, numeric)}
                                            dragging={dragging}
                                            interaction={interaction}
                                        />
                                    </div>
                                ),
                                'aria-labelledby': id,
                                'aria-describedby': `${id}-value`,
                                'aria-valuetext':
                                    numeric < 0
                                        ? label === 'N/A'
                                            ? 'Não se aplica'
                                            : 'Sem resposta'
                                        : `Nota ${numeric} de 10`,
                                onKeyDown: (event) => {
                                    if (
                                        disabled ||
                                        ![
                                            'Home',
                                            'End',
                                            'ArrowLeft',
                                            'ArrowRight',
                                            'ArrowUp',
                                            'ArrowDown',
                                            'PageUp',
                                            'PageDown',
                                            'Enter',
                                            ' '
                                        ].includes(event.key)
                                    )
                                        return;
                                    if (
                                        numeric < 0 &&
                                        [
                                            'Home',
                                            'ArrowLeft',
                                            'ArrowDown',
                                            'PageDown',
                                            'Enter',
                                            ' '
                                        ].includes(event.key)
                                    ) {
                                        onChange({ [question.field]: scale.numbers[0].value });
                                        if (event.key === 'Enter' || event.key === ' ')
                                            event.preventDefault();
                                    }
                                    showValue();
                                }
                            }}
                        />
                        <div
                            className="flex justify-between text-xs text-muted-foreground"
                            aria-hidden="true"
                        >
                            <span>0</span>
                            <span>10</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant={value === scale.notApplicable.value ? 'secondary' : 'outline'}
                            className="text-xs"
                            aria-pressed={value === scale.notApplicable.value}
                            aria-label={`N/A — Não se aplica: ${prompt}`}
                            disabled={disabled}
                            onClick={() =>
                                change(
                                    value === scale.notApplicable.value
                                        ? ''
                                        : scale.notApplicable.value
                                )
                            }
                        >
                            N/A — Não se aplica
                        </Button>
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
                        {!value && (
                            <span
                                className="ml-auto text-xs text-muted-foreground"
                                aria-hidden="true"
                            >
                                Sem resposta
                            </span>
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
