import { Link, useLocation } from '@tanstack/react-router';
import { House, Search, User, type LucideIcon, Utensils, UserRoundGroup } from 'lucide-react';
import { m } from 'motion/react';

import { useRestaurantShortcut } from '#/components/useRestaurantShortcut';
import { snappy, spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';

interface NavItem {
    to: '/' | '/turmas' | '/ru' | '/buscar' | '/perfil';
    label: string;
    icon: LucideIcon;
}

const navItems: NavItem[] = [
    { to: '/', label: 'Início', icon: House },
    { to: '/turmas', label: 'Turmas', icon: UserRoundGroup },
    { to: '/ru', label: 'RU', icon: Utensils },
    { to: '/buscar', label: 'Buscar', icon: Search },
    { to: '/perfil', label: 'Perfil', icon: User }
];

export const BottomNavigation: React.FC<{ hidden?: boolean }> = ({ hidden = false }) => {
    const location = useLocation();
    const pathname = location.pathname.replace(/(.)\/$/, '$1');
    const activeIndex = navItems.findIndex(
        (item) =>
            item.to === pathname ||
            ((item.to === '/turmas' || item.to === '/perfil') && pathname.startsWith(item.to + '/'))
    );
    const onRestaurantClick = useRestaurantShortcut(pathname);

    return (
        <m.nav
            inert={hidden}
            initial={false}
            animate={{ y: hidden ? 120 : 0 }}
            transition={spring}
            className="ui-bottom-nav fixed bottom-5 left-1/2 z-50 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border bg-card/80 px-1 py-1.5 text-card-foreground shadow-lg backdrop-blur-xl"
            aria-label="Navegação principal do aplicativo"
        >
            <div className="relative grid h-11 grid-cols-5">
                <m.div
                    aria-hidden="true"
                    className="ui-bottom-nav-indicator pointer-events-none absolute inset-y-0 left-0 w-1/5 px-1"
                    initial={false}
                    animate={{
                        x: `${Math.max(activeIndex, 0) * 100}%`,
                        opacity: activeIndex === -1 ? 0 : 1
                    }}
                    transition={spring}
                >
                    <div className="ui-bottom-nav-pill h-full rounded-full bg-primary/10 shadow-sm" />
                </m.div>
                {navItems.map((item, index) => {
                    const isActive = index === activeIndex;
                    return (
                        <Link
                            key={item.to}
                            to={item.to}
                            aria-label={item.label}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={item.to === '/ru' ? onRestaurantClick : undefined}
                            className={cn(
                                'ui-bottom-nav-item group relative flex h-full w-full items-center justify-center rounded-full px-1 transition-transform outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90 motion-reduce:transition-none',
                                isActive ? 'text-primary' : 'text-muted-foreground'
                            )}
                        >
                            <span
                                aria-hidden="true"
                                className="ui-bottom-nav-hover absolute inset-x-1 inset-y-0 rounded-full transition-colors group-hover:bg-muted"
                            />
                            <m.span
                                className="relative"
                                initial={false}
                                animate={{ scale: isActive ? 1.1 : 1 }}
                                transition={snappy}
                            >
                                <item.icon
                                    aria-hidden="true"
                                    strokeWidth={isActive ? 2.5 : 2}
                                    className="size-5"
                                />
                            </m.span>
                        </Link>
                    );
                })}
            </div>
        </m.nav>
    );
};
