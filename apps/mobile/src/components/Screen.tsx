import { ScrollView, type ScrollViewInstance, type ScrollViewProps, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OfflineBanner } from '@/components/OfflineBanner';
import { type RefreshFn, usePullToRefresh } from '@/lib/pull-to-refresh';
import { cn } from '@/lib/utils';

interface ScreenProps extends ScrollViewProps {
    // HeaderBar/BackHeader da página, fixo no topo como no web
    header?: React.ReactNode;
    // sem a barra de navegação inferior (login, curso)
    fullscreen?: boolean;
    // habilita o pull-to-refresh; veja `refreshQuery` do core
    onRefreshData?: RefreshFn;
    ref?: React.Ref<ScrollViewInstance>;
}

/** Página rolável no layout do web: coluna de até 2xl, header fixo, aviso de offline e espaço para a barra. */
export function Screen({
    header,
    fullscreen = false,
    onRefreshData,
    contentContainerClassName,
    children,
    ...props
}: ScreenProps) {
    const insets = useSafeAreaInsets();
    const refreshControl = usePullToRefresh(onRefreshData, header ? 0 : insets.top);
    return (
        // a página entra com fade, como o `main` do web
        <Animated.View entering={FadeIn.duration(200)} className="flex-1 bg-background">
            {header && (
                <View style={{ paddingTop: insets.top }} className="z-30 bg-background">
                    <View className="w-full max-w-2xl self-center px-4">{header}</View>
                </View>
            )}
            <ScrollView
                keyboardShouldPersistTaps="handled"
                refreshControl={refreshControl}
                className="flex-1"
                contentContainerStyle={{
                    paddingTop: header ? 0 : insets.top,
                    paddingBottom: insets.bottom + (fullscreen ? 16 : 96)
                }}
                contentContainerClassName={cn(
                    'w-full max-w-2xl self-center px-4',
                    header && 'pt-2',
                    contentContainerClassName
                )}
                {...props}
            >
                <OfflineBanner />
                {children}
            </ScrollView>
            {!header && (
                <View
                    pointerEvents="none"
                    style={{ height: insets.top }}
                    className="absolute inset-x-0 top-0 bg-background"
                />
            )}
        </Animated.View>
    );
}
