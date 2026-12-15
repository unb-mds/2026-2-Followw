import { cn } from '@/lib/utils';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as React from 'react';

const duration = 1000;

function Skeleton({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const sv = useSharedValue(1);

  React.useEffect(() => {
    sv.value = withRepeat(
      withTiming(0.5, { duration, reduceMotion: ReduceMotion.System }),
      -1,
      true,
      undefined,
      ReduceMotion.System
    );
    return () => cancelAnimation(sv);
  }, [sv]);

  const style = useAnimatedStyle(() => ({
    opacity: sv.value,
  }));
  return (
    <Animated.View
      style={style}
      className={cn('bg-muted rounded-md', className)}
      {...props}
    />
  );
}

export { Skeleton };
