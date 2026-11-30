import { addDays, nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { menuQueryOptions } from '@followw/core/queries/restaurant.ts';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter
} from '@tanstack/react-router';
import { createRequestHandler, renderSsrHtmlResponse } from '@tanstack/react-router/ssr/server';
import { createServerEntry } from '@tanstack/react-start/server';
import { describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { renderToStaticMarkup } from 'react-dom/server';

import { meQueryOptions } from '#/queries/me';
import { getRouter } from '#/router';
import { Route as FallbackRoute } from '#/routes/$';
import { Route as RootRoute } from '#/routes/__root';

import { callRoute } from '../helpers/route';

async function renderMissingPage(path: string) {
    const root = createRootRoute({ notFoundComponent: RootRoute.options.notFoundComponent });
    const fallback = createRoute({
        getParentRoute: () => root,
        path: '$',
        beforeLoad: () => callRoute(FallbackRoute.options.beforeLoad)
    });
    const router = createRouter({
        routeTree: root.addChildren([fallback]),
        history: createMemoryHistory({ initialEntries: [path] })
    });
    await router.load();
    return { router, markup: renderToStaticMarkup(<RouterProvider router={router} />) };
}

async function requestPage(path: string) {
    const request = new Request(`http://localhost${path}`);
    const handler = createRequestHandler({
        request,
        createRouter: () => {
            const router = getRouter();
            const { queryClient } = router.options.context;
            const now = nowInBrasilia();
            queryClient.setQueryData(meQueryOptions.queryKey, null);
            for (const date of [now.date, addDays(now.date, 1)]) {
                queryClient.setQueryData(menuQueryOptions({ date, user: null }).queryKey, []);
            }
            return router;
        }
    });
    return handler(({ router, responseHeaders }) =>
        renderSsrHtmlResponse({ router, responseHeaders, render: () => '<!doctype html>' })
    );
}

describe('página não encontrada', () => {
    test('hidrata a sessão anônima da 404 sem consultar o perfil', async () => {
        let profile: unknown;
        const server = createServerEntry({
            fetch: (request) =>
                createRequestHandler({ request, createRouter: getRouter })(
                    ({ router, responseHeaders }) => {
                        profile = router.options.context.queryClient.getQueryData(
                            meQueryOptions.queryKey
                        );
                        return renderSsrHtmlResponse({
                            router,
                            responseHeaders,
                            render: () => '<!doctype html>'
                        });
                    }
                )
        });
        const response = await server.fetch(new Request('http://localhost/nao-existe'));
        expect(response.status).toBe(404);
        expect(profile).toBeNull();
    });

    test.each(['/pagina-inexistente', '/nada/aqui?origem=teste', '/assets/arquivo-antigo.js'])(
        '%s retorna HTTP 404 sem redirecionar',
        async (path) => {
            const response = await requestPage(path);
            expect(response.status).toBe(404);
            expect(response.headers.get('location')).toBeNull();
        }
    );

    test.each(['/', '/ru'])('%s continua retornando HTTP 200', async (path) => {
        const response = await requestPage(path);
        expect(response.status).toBe(200);
    });

    test.each(['/pagina-inexistente', '/nada/aqui?origem=teste', '/assets/arquivo-antigo.js'])(
        '%s aciona a página 404 e preserva o endereço solicitado',
        async (path) => {
            const { router } = await renderMissingPage(path);
            expect(router.state.location.href).toBe(path);
        }
    );

    test('oferece retorno ao início sem abas de navegação', async () => {
        const { markup } = await renderMissingPage('/perdido');
        const browser = new Window();
        try {
            browser.document.body.innerHTML = markup;
            const document = browser.document;
            expect(document.querySelector('nav')).toBeNull();
            const returnLink = Array.from(document.querySelectorAll('a')).find((link) =>
                link.textContent.includes('Voltar ao início')
            );
            expect(returnLink?.getAttribute('href')).toBe('/');
        } finally {
            await browser.happyDOM.close();
        }
    });
});
