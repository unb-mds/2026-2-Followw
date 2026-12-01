export const NAV_HREFS = ['/', '/turmas', '/ru', '/buscar', '/perfil'] as const;

export const activeNavIndex = (pathname: string) =>
    NAV_HREFS.findIndex((href) => href === pathname);

// só as abas têm a barra; telas de detalhe ocupam a tela toda, como no web
export const showsNavigation = (pathname: string) => activeNavIndex(pathname) !== -1;

/** Com a aba do RU já ativa, um novo toque nela abre a carteirinha. */
export function restaurantTabHref(pathname: string) {
    return pathname === '/ru'
        ? ({ pathname: '/ru', params: { carteirinha: '1' } } as const)
        : '/ru';
}
