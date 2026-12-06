import { weekDays } from '@followw/core/lib/schedule.ts';
import { type DailyMenu, menuQueryOptions } from '@followw/core/queries/restaurant.ts';
import { QueryClient, QueryClientProvider, environmentManager } from '@tanstack/react-query';
import {
    Outlet,
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { renderToStaticMarkup } from 'react-dom/server';

import { PageStateProvider } from '#/components/PageState';
import { restaurantSelection } from '#/lib/restaurant-share';
import { meQueryOptions } from '#/queries/me';
import { Route } from '#/routes/_app/ru';
import { routeTree } from '#/routeTree.gen';

import { callRoute, fakeQueryClient, runLoader } from '../helpers/route';

function contextWith(
    user: {
        registration: string;
        unit?: { id: number; code: string | null; name: string };
    } | null
) {
    const paths: unknown[] = [];
    const queries: unknown[] = [];
    return {
        paths,
        queries,
        location: { search: {} },
        context: {
            queryClient: fakeQueryClient((queryKey) => {
                const path = queryKey[1];
                paths.push(path);
                queries.push(queryKey[2]);
                return path === '/me' ? user : [];
            })
        }
    };
}

describe('loader do RU', () => {
    test.each(['2026-02-30', 'abc', '2026-09-13', '2030-01-01'])(
        'ignora a data inválida ou fora da janela %s e consulta o cardápio atual',
        async (date) => {
            const context = contextWith(null);
            const data = await runLoader(Route, { ...context, location: { search: { date } } });
            expect(context.queries[1]).toMatchObject({
                params: { query: { start_date: weekDays(data.defaults.date, 7)[0].date } }
            });
        }
    );

    test.each([
        ['Darcy', 'https://followw.app/ru'],
        ['Gama', 'https://followw.app/ru?campus=Gama']
    ] as const)(
        'o campus %s aponta para uma canônica sem data nem refeição',
        async (campus, href) => {
            const head = await callRoute(Route.options.head, {
                match: { search: { campus }, context: { queryClient: new QueryClient() } }
            });
            expect(head?.links).toContainEqual({ rel: 'canonical', href });
            expect(head?.meta).toContainEqual({ name: 'robots', content: 'index, follow' });
        }
    );

    test.each([
        ['publicada', [{ date: '2026-10-25', dinner: [{ items: ['Sopa'] }] }]],
        ['fora do cache', undefined]
    ] as const)('mantém a prévia da refeição %s sem indexar o link com data', async (_, menus) => {
        const search = { date: '2026-10-25', meal: 'dinner', campus: 'Gama' } as const;
        const searchStr = `?${new URLSearchParams(search)}`;
        const queryClient = new QueryClient();
        if (menus) queryClient.setQueryData(menuQueryOptions(search).queryKey, menus);
        const head = await callRoute(Route.options.head, {
            match: { search, context: { queryClient } }
        });
        expect(head?.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
        expect(head?.links).toContainEqual({
            rel: 'canonical',
            href: `https://followw.app/ru${searchStr}`
        });
        expect(head?.meta).toContainEqual({
            property: 'og:url',
            content: `https://followw.app/ru${searchStr}`
        });
    });

    test('o cardápio atual é indexável mesmo sem refeição publicada', async () => {
        const queryClient = new QueryClient();
        queryClient.setQueryData(menuQueryOptions(restaurantSelection({})).queryKey, []);
        const head = await callRoute(Route.options.head, {
            match: { search: {}, context: { queryClient } }
        });
        expect(head?.meta).toContainEqual({ name: 'robots', content: 'index, follow' });
    });

    test('trocar dia, refeição ou campus só muda a URL, sem rodar o loader de novo', async () => {
        const context = contextWith(null);
        const router = createRouter({
            routeTree,
            context: context.context,
            history: createMemoryHistory({
                initialEntries: ['/ru?campus=Gama&meal=dinner&date=2026-10-25&theme=dark']
            }),
            origin: 'https://followw.app',
            isServer: false
        });
        await router.load();
        const match = () => router.state.matches.at(-1);
        const loaded = context.paths.length;
        await router.navigate({
            to: '/ru',
            search: { date: '2026-10-26', meal: 'lunch', campus: 'Gama' }
        });
        expect(context.paths).toHaveLength(loaded);
        expect(match()?.meta).toContainEqual({ title: 'Almoço do RU · 26/10/2026 | Followw UnB' });
        expect(match()?.links).toContainEqual({
            rel: 'canonical',
            href: 'https://followw.app/ru?date=2026-10-26&meal=lunch&campus=Gama'
        });
    });

    test('carrega o dia e o campus do link e mantém a refeição compartilhada', async () => {
        const context = contextWith({
            registration: '251000000',
            unit: { id: 672, code: 'FCTS', name: 'CAMPUS UNB CEILÂNDIA' }
        });
        const data = await runLoader(Route, {
            ...context,
            location: { search: { date: '2026-10-25', meal: 'dinner', campus: 'Gama' } }
        });
        expect(data.defaults.campus).toBe('Ceilandia');
        expect(context.queries[1]).toMatchObject({
            params: { query: { campus: 'Gama', start_date: '2026-10-19', end_date: '2026-10-25' } }
        });
    });
    test('visitantes consultam apenas perfil e cardápio público', async () => {
        const context = contextWith(null);
        const data = await runLoader(Route, context);
        expect(context.paths).toEqual(['/me', '/public/restaurant']);
        expect(data.defaults.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(['breakfast', 'lunch', 'dinner']).toContain(data.defaults.meal);
    });

    test('no SSR não consulta a conta, que fica para o cache do navegador', async () => {
        const context = contextWith({ registration: '251000000' });
        await runLoader(Route, context);
        expect(context.paths).toEqual(['/me', '/public/restaurant']);
    });

    test('na navegação autenticada carrega o menu sem esperar saldo e carteirinha', async () => {
        const context = contextWith({ registration: '251000000' });
        environmentManager.setIsServer(() => false);
        const data = await runLoader(Route, context).finally(() =>
            environmentManager.setIsServer(() => true)
        );
        expect(context.paths).toEqual(['/me', '/public/restaurant']);
        expect(data).toHaveProperty('defaults.meal');
    });
});

test('header do RU renderiza enquanto o loader ainda carrega', async () => {
    const Header = Route.options.staticData?.header;
    if (!Header) throw new Error('Header do RU ausente');
    const root = createRootRoute();
    const app = createRoute({
        getParentRoute: () => root,
        id: '_app',
        component: () => (
            <PageStateProvider page="/ru">
                <Header />
                <Outlet />
            </PageStateProvider>
        )
    });
    const ru = createRoute({
        getParentRoute: () => app,
        path: 'ru',
        loader: () => new Promise<never>(() => {})
    });
    const router = createRouter({
        routeTree: root.addChildren([app.addChildren([ru])]),
        history: createMemoryHistory({ initialEntries: ['/ru'] }),
        isServer: false,
        origin: 'http://localhost',
        defaultPendingMs: 0,
        defaultPendingComponent: () => null
    });
    void router.load();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const match = router.state.matches.at(-1);
    expect(match?.status).toBe('pending');
    expect(match?.loaderData).toBeUndefined();

    const client = new QueryClient();
    client.setQueryData(meQueryOptions.queryKey, null);
    const html = renderToStaticMarkup(
        <QueryClientProvider client={client}>
            <NuqsTestingAdapter>
                <RouterProvider router={router} />
            </NuqsTestingAdapter>
        </QueryClientProvider>
    );
    expect(html).toContain('Cardápio');
});

async function renderRu(
    url: string,
    menus: DailyMenu[],
    campus: 'Fazenda' | 'Ceilandia' = 'Fazenda'
) {
    const parsed = new URL(url, 'https://followw.app');
    const date = parsed.searchParams.get('date') ?? '2026-10-20';
    const client = new QueryClient();
    client.setQueryData(meQueryOptions.queryKey, null);
    client.setQueryData(menuQueryOptions({ campus, date }).queryKey, menus);
    const router = createRouter({
        routeTree,
        context: { queryClient: client },
        history: createMemoryHistory({ initialEntries: [url] }),
        origin: 'https://followw.app',
        isServer: false
    });
    await router.load();
    return renderToStaticMarkup(
        <QueryClientProvider client={client}>
            <NuqsTestingAdapter searchParams={parsed.search}>
                <RouterProvider router={router} />
            </NuqsTestingAdapter>
        </QueryClientProvider>
    );
}

describe('estados vazios da página /ru', () => {
    beforeEach(() => setSystemTime(new Date('2026-10-20T12:00:00-03:00')));
    afterEach(() => setSystemTime());

    const week: DailyMenu[] = [
        {
            date: '2026-10-20',
            breakfast: null,
            lunch: [{ key: 'main_dish', name: 'Prato principal padrão', items: ['Frango'] }],
            dinner: null
        },
        { date: '2026-10-21', breakfast: null, lunch: null, dinner: null },
        { date: '2026-10-25', breakfast: null, lunch: null, dinner: null }
    ];

    test('exibe regra fixa de fim de semana quando Fazenda não abre no domingo', async () => {
        const html = await renderRu('/ru?campus=Fazenda&date=2026-10-25&meal=lunch', week);
        expect(html).toContain('Sem refeições aos fins de semana');
        expect(html).toContain('Este campus não abre aos fins de semana.');
        expect(html).toContain('Ver cardápio');
    });

    test('exibe regra fixa de domingo quando Ceilândia não abre no domingo', async () => {
        const html = await renderRu(
            '/ru?campus=Ceilandia&date=2026-10-25&meal=lunch',
            [],
            'Ceilandia'
        );
        expect(html).toContain('Sem refeições aos domingos');
        expect(html).toContain('Este campus não abre aos domingos.');
    });

    test('exibe regra fixa "Este campus não oferece jantar." sem botão na Fazenda', async () => {
        const html = await renderRu('/ru?campus=Fazenda&date=2026-10-20&meal=dinner', week);
        expect(html).toContain('Sem jantar neste campus');
        expect(html).toContain('Este campus não oferece jantar.');
        expect(html).not.toContain('Ver cardápio atual');
        expect(html).not.toContain('Ver cardápio disponível');
    });

    test('exibe regra fixa de sábado sem jantar em Ceilândia', async () => {
        const html = await renderRu(
            '/ru?campus=Ceilandia&date=2026-10-24&meal=dinner',
            [],
            'Ceilandia'
        );
        expect(html).toContain('Sem jantar aos sábados');
        expect(html).toContain('Este campus não oferece jantar aos sábados.');
    });

    test('exibe "Sem refeições neste dia" quando dia útil publicado vem sem refeições', async () => {
        const html = await renderRu('/ru?campus=Fazenda&date=2026-10-21&meal=lunch', week);
        expect(html).toContain('Sem refeições neste dia');
        expect(html).toContain('Este campus não tem atendimento nesta data.');
    });

    test('exibe "Cardápio não publicado" quando dia útil normal não consta na resposta', async () => {
        const html = await renderRu('/ru?campus=Fazenda&date=2026-10-26&meal=lunch', []);
        expect(html).toContain('Cardápio não publicado');
        expect(html).toContain('Ver cardápio atual');
    });
});
