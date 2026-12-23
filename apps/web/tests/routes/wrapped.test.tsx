import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter
} from '@tanstack/react-router';
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../helpers/base-ui';
import { useDom } from '../helpers/dom';
import { fakeQueryClient, runLoader } from '../helpers/route';

const dom = useDom();
let Route: typeof import('#/routes/wrapped').Route;
let restore: (() => Promise<void>) | undefined;
beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ Route } = await import('#/routes/wrapped'));
});
afterAll(async () => {
    await restore?.();
});

test('sem login, o loader não redireciona e a prévia do link é entregue', async () => {
    const queryClient = fakeQueryClient(() => null);

    const result = await runLoader(Route, { context: { queryClient } });

    expect(result).toBeUndefined();
});

test('acesso direto ao Wrapped sem login leva para a home', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(meQueryOptions.queryKey, null);
    const root = createRootRoute();
    const router = createRouter({
        routeTree: root.addChildren([
            createRoute({ getParentRoute: () => root, path: '/', component: () => <p>Home</p> }),
            createRoute({
                getParentRoute: () => root,
                path: '/wrapped',
                component: Route.options.component
            })
        ]),
        history: createMemoryHistory({ initialEntries: ['/wrapped'] })
    });

    const view = dom.testing.render(
        <QueryClientProvider client={client}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    );

    expect(await view.findByText('Home')).toBeDefined();
    expect(router.state.location.pathname).toBe('/');
});

test('acesso direto ao Wrapped com login carrega a página', async () => {
    const queryClient = fakeQueryClient(() => ({ registration: '251000000' }));

    const result = await runLoader(Route, { context: { queryClient } });

    expect(result).toBeUndefined();
});
