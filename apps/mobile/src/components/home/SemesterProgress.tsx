import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
    FadeInDown,
    LayoutAnimationConfig,
    ReduceMotion,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming
} from 'react-native-reanimated';

import { AnimatedNumber } from '@/components/AnimatedNumber';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { ease } from '@/lib/motion';

export function SemesterProgress({
    remaining,
    percent,
    countdownLabel
}: {
    remaining: number;
    percent: number;
    countdownLabel: string;
}) {
    const [showPercentage, setShowPercentage] = useState(false);
    const reducedMotion = useReducedMotion();
    const fill = useSharedValue(0);
    const opacity = useSharedValue(0);

    useEffect(() => {
        if (!showPercentage) {
            opacity.value = withTiming(0, { duration: 300, easing: ease });
            fill.value = percent;
            return;
        }
        opacity.value = withTiming(1, { duration: 300, easing: ease });
        if (reducedMotion || percent === 0) {
            fill.value = percent;
            return;
        }
        fill.value = 0;
        fill.value = withTiming(percent, { duration: 450, easing: ease });
    }, [showPercentage, percent, reducedMotion, fill, opacity]);

    const fillStyle = useAnimatedStyle(() => ({
        width: `${fill.value}%`,
        opacity: opacity.value
    }));

    return (
        <Card size="sm" className="relative min-h-24 flex-[2] justify-center px-5 py-4">
            <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={fillStyle}
                className="absolute inset-y-0 left-0 bg-primary/5"
            />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                    showPercentage
                        ? 'Mostrar dias restantes do período de aulas'
                        : 'Mostrar porcentagem do período de aulas'
                }
                accessibilityValue={{ min: 0, max: 100, now: percent }}
                onPress={() => setShowPercentage((current) => !current)}
                className="absolute inset-0 z-20"
            />
            <View accessibilityLiveRegion="polite" pointerEvents="none" className="relative z-10">
                <LayoutAnimationConfig skipEntering>
                    <Animated.View
                        key={showPercentage ? 'percentage' : 'countdown'}
                        entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)}
                        className="gap-1"
                    >
                        <Text
                            role="heading"
                            aria-level={3}
                            className="text-3xl leading-none font-medium text-foreground tabular-nums"
                        >
                            {showPercentage ? (
                                <AnimatedNumber
                                    value={percent}
                                    format={(value) => `${Math.round(value)}%`}
                                    className="text-3xl leading-none font-semibold text-foreground tabular-nums"
                                />
                            ) : (
                                <>
                                    <Text className="text-3xl leading-none font-semibold text-foreground tabular-nums">
                                        {remaining}
                                    </Text>
                                    {remaining === 1 ? ' dia' : ' dias'}
                                </>
                            )}
                        </Text>
                        <Text className="text-sm text-muted-foreground">
                            {showPercentage ? 'do período de aulas' : countdownLabel}
                        </Text>
                    </Animated.View>
                </LayoutAnimationConfig>
            </View>
        </Card>
    );
}
