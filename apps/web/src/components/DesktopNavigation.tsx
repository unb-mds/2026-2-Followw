import { useQuery } from '@tanstack/react-query';
import { Link, useMatches } from '@tanstack/react-router';
import { House, Search, User, UserRoundGroup, Utensils } from 'lucide-react';
import { m } from 'motion/react';

import { FollowwLogo } from '#/components/FollowwLogo';
import { SettingsLink } from '#/components/SettingsLink';
import { useRestaurantShortcut } from '#/components/useRestaurantShortcut';
import { spring } from '#/lib/motion';
import { cn } from '#/lib/shadcn';
import { meQueryOptions } from '#/queries/me';

const items = [
    { to: '/', label: 'Início', icon: House },
    { to: '/turmas', label: 'Turmas', icon: UserRoundGroup },
    { to: '/ru', label: 'RU', icon: Utensils }
] as const;

const itemClass =
    'ui-desktop-nav-item relative flex h-12 w-28 items-center justify-center gap-2 rounded-full text-sm font-medium transition-[color,background-color,scale] duration-200 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring active:scale-95 motion-reduce:transition-none';

export function DesktopNavigation() {
    const pathname = useMatches({ select: (matches) => matches.at(-1)?.pathname ?? '/' });
    const { data: user, isPending } = useQuery(meQueryOptions);
    const onRestaurantClick = useRestaurantShortcut(pathname);
    const profile = pathname === '/perfil' || pathname.startsWith('/perfil/');
    const searching = pathname === '/buscar';

    return (
        <div className="desktop-navigation sticky top-0 z-40 flex h-28 shrink-0 items-center justify-between gap-6 bg-background/95 px-16 backdrop-blur-xl">
            <div className="flex shrink-0 items-center gap-5">
                <Link
                    to="/"
                    aria-label="Followw, início"
                    className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                    <FollowwLogo className="size-10" />
                </Link>
                <nav
                    aria-label="Navegação principal do aplicativo"
                    className="ui-desktop-nav-list flex items-center rounded-full border bg-muted/40 p-2 shadow-sm"
                >
                    {items.map(({ to, label, icon: Icon }) => {
                        const active = to === '/' ? pathname === '/' : pathname.startsWith(to);
                        return (
                            <Link
                                key={to}
                                to={to}
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                    itemClass,
                                    active
                                        ? 'text-primary hover:bg-transparent'
                                        : 'text-muted-foreground'
                                )}
                                onClick={to === '/ru' ? onRestaurantClick : undefined}
                            >
                                {active && (
                                    <m.span
                                        layoutId="desktop-navigation-pill"
                                        aria-hidden="true"
                                        className="ui-desktop-nav-pill absolute inset-0 rounded-full bg-primary/10"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={spring}
                                    />
                                )}
                                <Icon aria-hidden="true" className="relative size-5" />
                                <span className="relative">{label}</span>
                            </Link>
                        );
                    })}
                    {!searching && (
                        <Link to="/buscar" className={cn(itemClass, 'text-muted-foreground')}>
                            <Search aria-hidden="true" className="relative size-5" />
                            <span className="relative">Buscar</span>
                        </Link>
                    )}
                </nav>
            </div>
            <div className="flex shrink-0 items-center gap-3">
                {pathname === '/perfil' && <SettingsLink />}
                <Link
                    to="/perfil"
                    aria-current={profile ? 'page' : undefined}
                    className={cn(
                        'ui-desktop-nav-profile flex h-14 shrink-0 items-center gap-2 rounded-full border bg-muted/40 px-5 text-sm font-medium text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                        profile && 'border-primary/30 bg-primary/10 text-primary hover:text-primary'
                    )}
                >
                    <User aria-hidden="true" className="size-5" />
                    {user ? 'Perfil' : isPending ? 'Carregando conta' : 'Entrar'}
                </Link>
            </div>
        </div>
    );
}
