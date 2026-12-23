import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterProvider,
    Outlet,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter
} from '@tanstack/react-router';
import { describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { NuqsAdapter } from 'nuqs/adapters/tanstack-router';
import { renderToStaticMarkup } from 'react-dom/server';

import { meQueryOptions } from '#/queries/me';
import { Route as LoginRoute } from '#/routes/login';
import { Route as PrivacyRoute } from '#/routes/privacidade';

async function renderPage(path: string, user: { name: string } | null = null) {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData<{ name: string } | null>(meQueryOptions.queryKey, user);
    const root = createRootRoute({
        component: () => (
            <NuqsAdapter>
                <Outlet />
            </NuqsAdapter>
        )
    });
    const privacy = createRoute({
        getParentRoute: () => root,
        path: '/privacidade',
        component: PrivacyRoute.options.component
    });
    const login = createRoute({
        getParentRoute: () => root,
        path: '/login',
        component: LoginRoute.options.component
    });
    const router = createRouter({
        routeTree: root.addChildren([privacy, login]),
        history: createMemoryHistory({ initialEntries: [path] })
    });
    await router.load();
    try {
        return renderToStaticMarkup(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        );
    } finally {
        client.clear();
    }
}

describe('privacidade e termos', () => {
    test.each([null, { name: 'Estudante' }])(
        'a página abre com as seções ligadas pelo rodapé do login para a sessão %p',
        async (user) => {
            const markup = await renderPage('/privacidade', user);
            expect(markup).toContain('id="politica-de-privacidade"');
            expect(markup).toContain('id="termos-de-uso"');
        }
    );

    test('política de privacidade informa ausência de session replay, exportação em JSON e uso de cookies cifrados', async () => {
        const markup = await renderPage('/privacidade');

        expect(markup).toContain('session replay');
        expect(markup).toContain('Desativamos a captura automática');
        expect(markup).toContain('identificador de sessão');
        expect(markup).toContain('extrato do RU');
        expect(markup).toContain('lista de avaliações institucionais');
        expect(markup).toContain('AES-256-GCM');
        expect(markup).toContain('href="/configuracoes"');
        expect(markup).toContain('href="/excluir-conta"');
    });

    test('rodapé do login oferece links para privacidade e termos de uso', async () => {
        const browser = new Window();
        try {
            browser.document.body.innerHTML = await renderPage('/login');
            const links = [...browser.document.querySelectorAll('footer a')].map((link) => ({
                text: link.textContent,
                href: link.getAttribute('href')
            }));
            expect(links).toEqual([
                { text: 'Política de privacidade', href: '/privacidade#politica-de-privacidade' },
                { text: 'Termos de uso', href: '/privacidade#termos-de-uso' }
            ]);
        } finally {
            await browser.happyDOM.abort();
        }
    });
});
