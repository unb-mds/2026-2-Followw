import { House, Search, User, UserRoundGroup, Utensils, type LucideIcon } from 'lucide-react';

export interface NavItem {
    to: '/' | '/turmas' | '/ru' | '/buscar' | '/perfil';
    label: string;
    icon: LucideIcon;
}

// mesma ordem na navegação inferior e na sidebar
export const NAV_ITEMS: NavItem[] = [
    { to: '/', label: 'Início', icon: House },
    { to: '/turmas', label: 'Turmas', icon: UserRoundGroup },
    { to: '/ru', label: 'RU', icon: Utensils },
    { to: '/buscar', label: 'Buscar', icon: Search },
    { to: '/perfil', label: 'Perfil', icon: User }
];

/** A rota do item ou uma página dentro dela, como `/turmas/123`. */
export function isNavActive(to: NavItem['to'], pathname: string) {
    if (to === '/') return pathname === '/';
    return pathname === to || pathname.startsWith(`${to}/`);
}
