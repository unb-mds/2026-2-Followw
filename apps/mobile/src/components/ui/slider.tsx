import { useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { cn } from '@/lib/utils';

const THUMB = 16;
const PADDING = THUMB / 2;

interface SliderProps {
    min?: number;
    max?: number;
    step?: number;
    marks?: boolean;
    // sem valor, o marcador fica apagado e a barra vazia
    value: number | null;
    disabled?: boolean;
    className?: string;
    accessibilityLabel?: string;
    accessibilityValueText?: string;
    onValueChange: (value: number) => void;
}

/** Controle deslizante: toque ou arraste; leitores de tela ajustam em ±step. */
export function Slider({
    min = 0,
    max = 100,
    step = 1,
    marks = false,
    value,
    disabled = false,
    className,
    accessibilityLabel,
    accessibilityValueText,
    onValueChange
}: SliderProps) {
    const [width, setWidth] = useState(0);
    const steps = Math.max(1, Math.round((max - min) / step));
    const track = Math.max(0, width - THUMB);
    const position = (index: number) => PADDING + (index / steps) * track;

    function select(x: number) {
        if (disabled || track === 0) return;
        const ratio = Math.min(1, Math.max(0, (x - PADDING) / track));
        const next = min + Math.round(ratio * steps) * step;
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
        else onValueChange(Math.min(max, Math.max(min, value + direction * step)));
    }

    const stepIndex = value === null ? 0 : (value - min) / step;
    const filled = value === null ? 0 : position(stepIndex) - PADDING;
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
                className={cn('min-h-11 justify-center', disabled && 'opacity-50', className)}
            >
                <View
                    className="absolute h-1.5 rounded-full bg-muted"
                    style={{ left: PADDING, right: PADDING }}
                />
                <View
                    className="absolute h-1.5 rounded-full bg-primary"
                    style={{ left: PADDING, width: filled }}
                />
                {marks &&
                    Array.from({ length: steps + 1 }, (_, index) => (
                        <View
                            key={index}
                            className="absolute size-1 rounded-full bg-foreground/25"
                            style={{ left: position(index) - 2 }}
                        />
                    ))}
                <View
                    className={cn(
                        'absolute size-4 rounded-full border bg-background shadow-sm',
                        value === null ? 'border-muted-foreground bg-muted' : 'border-primary'
                    )}
                    style={{ left: position(stepIndex) - PADDING }}
                />
            </View>
        </GestureDetector>
    );
}
