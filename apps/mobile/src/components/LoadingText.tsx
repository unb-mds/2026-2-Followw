import { useContext } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { withUniwind } from 'uniwind';

import { Text, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const Spinner = withUniwind(ActivityIndicator, {
    color: { fromClassName: 'className', styleProperty: 'color' }
});

export function LoadingText({
    className,
    children
}: {
    className?: string;
    children: React.ReactNode;
}) {
    const textClass = useContext(TextClassContext);
    return (
        <View
            accessibilityRole="progressbar"
            className={cn('flex-row items-center gap-2', className)}
        >
            <Spinner
                size="small"
                className={cn('shrink-0', textClass ?? 'text-muted-foreground')}
            />
            <Text className={cn(!textClass && 'text-sm text-muted-foreground')}>{children}</Text>
        </View>
    );
}
