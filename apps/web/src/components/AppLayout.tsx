import { useLocation, useMatches } from '@tanstack/react-router';
import { m } from 'motion/react';
import { createElement } from 'react';

import { BottomNavigation } from '#/components/BottomNavigation';
import { DesktopContext } from '#/components/DesktopContext';
import { HeaderBar } from '#/components/HeaderBar';
import { OfflineBanner } from '#/components/OfflineBanner';
import { PageStateProvider } from '#/components/PageState';
import { Sidebar } from '#/components/Sidebar';
import { Toaster } from '#/components/ui/toast';
import { useDesktopEligibility, useHydrated } from '#/lib/desktop';
import { useEntrance } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

// só opacidade: transform no <main> quebraria os elementos fixed das páginas durante a entrada
const page = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2 } } };

declare module '@tanstack/react-router' {
    interface StaticDataRouteOption {
        // header da página; sem ele, só o logo
        header?: React.FC;
        presentation?: 'fullscreen';
        // esconde a navegação inferior no mobile (telas de detalhe)
        hideNavigation?: boolean;
    }
}

interface AppLayoutProps {
    children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
    const desktop = useDesktopEligibility();
    // até hidratar, as duas navegações saem no HTML e o CSS mostra a da largura atual
    const hydrated = useHydrated();
    const header =
        useMatches({ select: (matches) => matches.at(-1)?.staticData.header }) ?? HeaderBar;
    const pathname = useLocation({ select: (location) => location.pathname });
    const rendered = useMatches({ select: (matches) => matches.at(-1)?.pathname });
    const entrance = useEntrance();

    const fullscreen = useMatches({
        select: (matches) => matches.at(-1)?.staticData.presentation === 'fullscreen'
    });
    const hideNavigation = useMatches({
        select: (matches) => matches.at(-1)?.staticData.hideNavigation === true
    });
    return (
        <DesktopContext value={desktop}>
            <div
                className={cn(
                    'flex min-h-dvh bg-background text-foreground',
                    fullscreen && 'lg:h-dvh lg:overflow-hidden'
                )}
            >
                {(desktop || !hydrated) && <Sidebar className="max-lg:hidden" />}
                <div
                    className={cn('flex min-w-0 flex-1 flex-col', !fullscreen && 'overflow-x-clip')}
                >
                    <div
                        className={
                            fullscreen
                                ? 'flex min-h-0 flex-1 flex-col'
                                : 'mx-auto w-full max-w-2xl px-4 lg:max-w-7xl lg:px-8'
                        }
                    >
                        <PageStateProvider page={pathname}>
                            {!fullscreen && createElement(header)}
                            <OfflineBanner />
                            <m.main
                                key={rendered}
                                variants={page}
                                {...entrance}
                                className={
                                    fullscreen
                                        ? 'flex min-h-0 flex-1 flex-col'
                                        : 'flex-1 pt-2 pb-24 lg:pb-10'
                                }
                            >
                                {children}
                            </m.main>
                        </PageStateProvider>
                        {!fullscreen && (!desktop || !hydrated) && (
                            <BottomNavigation className="lg:hidden" hidden={hideNavigation} />
                        )}
                        <Toaster />
                    </div>
                </div>
            </div>
        </DesktopContext>
    );
};
