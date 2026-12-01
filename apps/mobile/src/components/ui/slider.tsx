import { useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { cn } from '@/lib/utils';

const THUMB = 20;
const PADDING = THUMB / 2;

interface SliderProps {
    min?: number;
    max?: number;
    // sem valor, o marcador fica apagado e a barra vazia
    value: number | null;
    disabled?: boolean;
    className?: string;
    accessibilityLabel?: string;
    accessibilityValueText?: string;
    onValueChange: (value: number) => void;
}

/** Controle deslizante de passo inteiro: toque ou arraste; leitores de tela ajustam em ±1. */
export function Slider({
    min = 0,
    max = 10,
    value,
    disabled = false,
    className,
    accessibilityLabel,
    accessibilityValueText,
    onValueChange
}: SliderProps) {
    const [width, setWidth] = useState(0);
    const steps = max - min;
    const track = Math.max(0, width - THUMB);
    const position = (step: number) => PADDING + (step / steps) * track;

    function select(x: number) {
        if (disabled || track === 0) return;
        const ratio = Math.min(1, Math.max(0, (x - PADDING) / track));
        const next = min + Math.round(ratio * steps);
        if (next !== value) onValueChange(next);
    }

    const tap = Gesture.Tap()
        .runOnJS(true)
        .onEnd((event, success) => {
            if (success) select(event.x);
        });
    const pan = Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-6, 6])
        .failOffsetY([-12, 12])
        .onUpdate((event) => select(event.x));

    function adjust(direction: 1 | -1) {
        if (disabled) return;
        if (value === null) onValueChange(min);
        else onValueChange(Math.min(max, Math.max(min, value + direction)));
    }

    const filled = value === null ? 0 : position(value - min) - PADDING;
    return (
        <GestureDetector gesture={Gesture.Race(pan, tap)}>
            <View
                accessibilityRole="adjustable"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={{ disabled }}
                accessibilityValue={{
                    min,
                    max,
                    now: value ?? undefined,
                    text: accessibilityValueText
                }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(event) =>
                    adjust(event.nativeEvent.actionName === 'increment' ? 1 : -1)
                }
                onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
                className={cn('h-9 justify-center', disabled && 'opacity-50', className)}
            >
                <View
                    className="absolute h-1 rounded-full bg-muted"
                    style={{ left: PADDING, right: PADDING }}
                />
                <View
                    className="absolute h-1 rounded-full bg-primary"
                    style={{ left: PADDING, width: filled }}
                />
                {Array.from({ length: steps + 1 }, (_, step) => (
                    <View
                        key={step}
                        className="absolute size-1 rounded-full bg-muted-foreground/40"
                        style={{ left: position(step) - 2 }}
                    />
                ))}
                <View
                    className={cn(
                        'absolute size-5 rounded-full border-2 bg-background',
                        value === null ? 'border-muted-foreground bg-muted' : 'border-primary'
                    )}
                    style={{ left: position(value === null ? 0 : value - min) - PADDING }}
                />
            </View>
        </GestureDetector>
    );
}
