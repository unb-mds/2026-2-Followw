import { titleCase } from '@followw/core/lib/profile.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { m } from 'motion/react';
import { useId } from 'react';

import type { NavItem } from '#/lib/navigation';

import { FollowwLogo } from '#/components/FollowwLogo';
import { useRestaurantShortcut } from '#/components/useRestaurantShortcut';
import { spring } from '#/lib/motion';
import { isNavActive, NAV_ITEMS } from '#/lib/navigation';
import { keepRecentOrder, useRecentClassrooms } from '#/lib/recent-classrooms';
import { cn } from '#/lib/shadcn';
import { meQueryOptions } from '#/queries/me';

const linkClass =
    'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:focus-ring motion-reduce:transition-none';

/** Navegação do desktop: mesmos destinos da navegação inferior, com as turmas abertas por último. */
export function Sidebar({ className }: { className?: string }) {
    const pathname = useLocation({
        select: (location) => location.pathname.replace(/(.)\/$/, '$1')
    });
    const { data: user, isPending } = useQuery(meQueryOptions);
    const onRestaurantClick = useRestaurantShortcut(pathname);
    const main = NAV_ITEMS.filter((item) => item.to !== '/perfil');
    const profile = NAV_ITEMS.find((item) => item.to === '/perfil');

    return (
        <nav
            aria-label="Navegação principal do aplicativo"
            className={cn(
                'sticky top-0 flex h-dvh w-sidebar shrink-0 flex-col gap-6 overflow-y-auto p-3',
                className
            )}
        >
            <Link
                to="/"
                aria-label="Followw, início"
                className="flex h-10 items-center gap-2 self-start rounded-lg px-2 focus-visible:focus-ring"
            >
                <FollowwLogo className="size-8" />
                <span aria-hidden="true" className="text-lg font-bold tracking-tight">
                    Followw
                </span>
            </Link>
            <ul className="flex flex-col gap-1">
                {main.map((item) => (
                    <li key={item.to}>
                        <SidebarLink
                            item={item}
                            pathname={pathname}
                            onClick={item.to === '/ru' ? onRestaurantClick : undefined}
                        />
                    </li>
                ))}
            </ul>
            {user && <RecentClassrooms pathname={pathname} />}
            {profile && (
                <div className="mt-auto">
                    <SidebarLink
                        item={profile}
                        pathname={pathname}
                        label={user ? 'Perfil' : isPending ? 'Carregando conta' : 'Entrar'}
                    />
                </div>
            )}
        </nav>
    );
}

function SidebarLink({
    item: { to, label, icon: Icon },
    pathname,
    label: text = label,
    onClick
}: {
    item: NavItem;
    pathname: string;
    label?: string;
    onClick?: (event: React.MouseEvent) => void;
}) {
    const active = isNavActive(to, pathname);
    return (
        <Link
            to={to}
            // o Link marca a página exata; numa página da seção, como uma turma, marca só o local
            activeOptions={{ exact: true }}
            aria-current={active ? (pathname === to ? 'page' : 'true') : undefined}
            onClick={onClick}
            className={cn(
                linkClass,
                active
                    ? 'text-primary hover:bg-transparent'
                    : 'text-muted-foreground hover:text-foreground'
            )}
        >
            {active && (
                <m.span
                    layoutId="sidebar-active"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-primary/10"
                    transition={spring}
                />
            )}
            <Icon aria-hidden="true" strokeWidth={active ? 2.5 : 2} className="relative size-5" />
            <span className="relative">{text}</span>
        </Link>
    );
}

function RecentClassrooms({ pathname }: { pathname: string }) {
    const stored = useRecentClassrooms();
    const { data: classrooms } = useQuery({
        ...allClassroomsQueryOptions,
        enabled: stored.length > 0
    });
    const heading = useId();
    const recents = classrooms
        ? stored.filter(({ id }) => classrooms.some((classroom) => classroom.id === id))
        : stored;
    if (recents.length === 0) return null;

    return (
        <section aria-labelledby={heading} className="flex flex-col gap-1">
            <h2 id={heading} className="px-3 pb-1 text-xs font-medium text-muted-foreground">
                Turmas recentes
            </h2>
            <ul className="flex flex-col gap-1">
                {recents.map((classroom) => {
                    const current = pathname === `/turmas/${classroom.id}`;
                    return (
                        <li key={classroom.id}>
                            <Link
                                to="/turmas/$id"
                                params={{ id: classroom.id }}
                                aria-current={current ? 'page' : undefined}
                                onClick={keepRecentOrder}
                                className={cn(
                                    'flex flex-col rounded-lg px-3 py-1.5 transition-colors hover:bg-muted focus-visible:focus-ring motion-reduce:transition-none',
                                    current && 'bg-muted'
                                )}
                            >
                                <span className="text-xs font-semibold text-primary">
                                    {classroom.code}
                                </span>
                                <span className="truncate text-sm">
                                    {titleCase(classroom.name)}
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
