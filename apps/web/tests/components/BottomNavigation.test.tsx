import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    RouterProvider
} from '@tanstack/react-router';
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { BottomNavigation } from '#/components/BottomNavigation';

async function renderNavigation(pathname: string, hidden = false) {
    const rootRoute = createRootRoute({ component: () => <BottomNavigation hidden={hidden} /> });
    const routeTree = rootRoute.addChildren(
        ['/', '/turmas', '/turmas/$id', '/ru', '/buscar', '/perfil'].map((path) =>
            createRoute({ getParentRoute: () => rootRoute, path })
        )
    );
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [pathname] }),
        trailingSlash: 'preserve'
    });
    await router.load();

    return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe('BottomNavigation', () => {
    test('em telas de detalhe sai da tela por baixo e fica inerte', async () => {
        const visible = await renderNavigation('/');
        expect(visible).not.toContain('inert');
        expect(visible).not.toContain('translateY(120px)');
        const hidden = await renderNavigation('/turmas/123', true);
        expect(hidden).toContain('inert');
        expect(hidden).toContain('translateY(120px)');
    });

    test('oferece apenas ícones com destinos e nomes acessíveis', async () => {
        const markup = await renderNavigation('/');
        const links = [...markup.matchAll(/<a\b([^>]*)>([^]*?)<\/a>/g)].map(
            ([, attributes, content]) => ({
                href: attributes.match(/href="([^"]*)"/)?.[1],
                label: attributes.match(/aria-label="([^"]*)"/)?.[1],
                role: attributes.match(/role="([^"]*)"/)?.[1],
                text: content.replace(/<[^>]*>/g, '').trim()
            })
        );

        expect(links).toEqual([
            { href: '/', label: 'Início', role: undefined, text: '' },
            { href: '/turmas', label: 'Turmas', role: undefined, text: '' },
            { href: '/ru', label: 'RU', role: undefined, text: '' },
            { href: '/buscar', label: 'Buscar', role: undefined, text: '' },
            { href: '/perfil', label: 'Perfil', role: undefined, text: '' }
        ]);
    });

    test.each([
        ['/', 'Início'],
        ['/turmas', 'Turmas'],
        ['/turmas/', 'Turmas'],
        ['/turmas/123', 'Turmas'],
        ['/turmas/123/', 'Turmas'],
        ['/ru', 'RU'],
        ['/ru/', 'RU'],
        ['/buscar', 'Buscar'],
        ['/buscar/', 'Buscar'],
        ['/perfil', 'Perfil'],
        ['/perfil/', 'Perfil']
    ])('indica apenas a página atual em %s', async (pathname, label) => {
        const markup = await renderNavigation(pathname);
        const activeLabels = [...markup.matchAll(/<a\b([^>]*)>/g)]
            .filter(([, attributes]) => attributes.includes('aria-current="page"'))
            .map(([, attributes]) => attributes.match(/aria-label="([^"]*)"/)?.[1]);

        expect(activeLabels).toEqual([label]);
    });
});
