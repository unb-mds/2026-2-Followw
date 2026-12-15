import type {
    AnswersChange,
    EvaluationTarget
} from '@followw/core/lib/institutional-evaluation.ts';

import { questionPrompt } from '@followw/core/lib/institutional-evaluation.ts';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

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
    const prompt = questionPrompt(question);
    const scale = ratingScale(question);
    const note = scale?.numbers.findIndex((choice) => choice.value === value) ?? -1;
    const notApplicable = scale !== undefined && value === scale.notApplicable.value;
    // nota de antes do N/A, devolvida ao desmarcá-lo
    const [remembered, setRemembered] = useState(-1);
    const shown = notApplicable ? remembered : note;
    const locked = disabled || notApplicable;
    const change = (next: string) => onChange({ [question.field]: next });

    function toggleNotApplicable(checked: boolean) {
        if (checked) {
            setRemembered(note);
            change(scale?.notApplicable.value ?? '');
        } else change(remembered >= 0 ? (scale?.numbers[remembered].value ?? '') : '');
    }

    return (
        <View className="gap-2 overflow-hidden rounded-2xl border border-foreground/8 bg-card p-3 shadow-card">
            <View className="flex-row items-center gap-2.5">
                <View className="size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Text className="text-xs font-semibold text-primary tabular-nums">
                        {index + 1}
                    </Text>
                </View>
                <Text className="flex-1 text-sm leading-snug">{prompt}</Text>
            </View>
            {scale ? (
                <>
                    <View className="flex-row items-start gap-4">
                        <View className="min-w-0 flex-1">
                            <Slider
                                min={0}
                                max={10}
                                marks
                                value={shown < 0 ? null : shown}
                                disabled={locked}
                                accessibilityLabel={prompt}
                                accessibilityValueText={
                                    note >= 0
                                        ? `Nota ${note} de 10`
                                        : notApplicable
                                          ? 'Não se aplica'
                                          : 'Sem resposta'
                                }
                                onValueChange={(next) => change(scale.numbers[next].value)}
                            />
                            <View className="flex-row justify-between gap-6">
                                <Text className="shrink text-xs text-muted-foreground">
                                    Discordo totalmente
                                </Text>
                                <Text className="shrink text-right text-xs text-muted-foreground">
                                    Concordo totalmente
                                </Text>
                            </View>
                        </View>
                        <View className="min-h-11 min-w-12 items-end justify-center">
                            <Text
                                className={cn(
                                    'text-2xl font-semibold tabular-nums',
                                    note >= 0 || notApplicable
                                        ? 'text-primary'
                                        : 'text-muted-foreground'
                                )}
                            >
                                {note >= 0 ? note : notApplicable ? 'N/A' : '–'}
                            </Text>
                        </View>
                    </View>
                    <View className="min-h-7 flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-2">
                            <Checkbox
                                accessibilityLabel={`Não se aplica: ${prompt}`}
                                checked={notApplicable}
                                disabled={disabled}
                                onCheckedChange={toggleNotApplicable}
                            />
                            <Label
                                disabled={disabled}
                                className="text-sm"
                                onPress={() => !disabled && toggleNotApplicable(!notApplicable)}
                            >
                                Não se aplica
                            </Label>
                        </View>
                        {value !== '' && (
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled}
                                accessibilityLabel={`Limpar resposta: ${prompt}`}
                                onPress={() => {
                                    setRemembered(-1);
                                    change('');
                                }}
                            >
                                <Text className="text-xs">Limpar</Text>
                            </Button>
                        )}
                    </View>
                </>
            ) : (
                <Select
                    value={value}
                    items={[
                        { value: '', label: 'Sem resposta' },
                        ...question.choices.map(({ value: choice, label }) => ({
                            value: choice,
                            label
                        }))
                    ]}
                    onValueChange={change}
                >
                    <SelectTrigger
                        accessibilityLabel={prompt}
                        disabled={disabled}
                        className="h-11 self-stretch"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent title={prompt}>
                        <SelectItem value="">Sem resposta</SelectItem>
                        {question.choices.map((choice) => (
                            <SelectItem key={choice.value} value={choice.value}>
                                {choice.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
        </View>
    );
}
