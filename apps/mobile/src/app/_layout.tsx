import '@/global.css';
import {
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    useFonts
} from '@expo-google-fonts/dm-sans';
import { PERSIST_MAX_AGE, shouldPersistQuery } from '@followw/core/queries/persist.ts';
import { PortalHost } from '@rn-primitives/portal';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { BottomNavigation } from '@/components/BottomNavigation';
import { ThemeFade } from '@/components/ThemeFade';
import { Toaster } from '@/components/ui/toast';
import { AnalyticsProvider } from '@/lib/analytics';
import { useNavigationTheme } from '@/lib/colors';
import { PERSIST_BUSTER, persister, queryClient } from '@/lib/query-client';
import { installApiClient } from '@/lib/session';
import { applyStoredTheme } from '@/lib/theme';
import { useSessionRefresh } from '@/queries/auth';

installApiClient();
applyStoredTheme();
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
    const [fontsLoaded] = useFonts({
        DMSans_400Regular,
        DMSans_500Medium,
        DMSans_600SemiBold,
        DMSans_700Bold
    });
    const [restored, setRestored] = useState(false);
    const ready = fontsLoaded && restored;
    useEffect(() => {
        if (ready) SplashScreen.hide();
    }, [ready]);

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <AnalyticsProvider>
                <PersistQueryClientProvider
                    client={queryClient}
                    persistOptions={{
                        persister,
                        maxAge: PERSIST_MAX_AGE,
                        buster: PERSIST_BUSTER,
                        dehydrateOptions: {
                            shouldDehydrateQuery: (query) => shouldPersistQuery(query)
                        }
                    }}
                    onSuccess={() => setRestored(true)}
                    onError={() => setRestored(true)}
                >
                    {ready && <RootNavigator />}
                </PersistQueryClientProvider>
            </AnalyticsProvider>
        </GestureHandlerRootView>
    );
}

function RootNavigator() {
    // renovar a sessão salvaria de volta os dados que a exclusão acabou de apagar
    useSessionRefresh(usePathname() !== '/excluir-conta');
    const theme = useNavigationTheme();
    return (
        <ThemeProvider value={theme}>
            <StatusBar style="auto" />
            <Stack screenOptions={{ headerShown: false }} />
            <BottomNavigation />
            <PortalHost />
            <Toaster />
            <ThemeFade />
        </ThemeProvider>
    );
}
