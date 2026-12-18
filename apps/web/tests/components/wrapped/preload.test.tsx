import type { Middleware } from 'openapi-fetch';

import { useWrappedSummary } from '@followw/core/lib/wrapped.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { wrappedProgressQueryOptions } from '@followw/core/queries/wrapped.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, jest, test } from 'bun:test';

import { ssrRequest } from '#/queries/ssr';

import { useDom } from '../../helpers/dom';

const dom = useDom();
let client: QueryClient;
let middleware: Middleware;
let requests: string[];
let progress: { synced: number; total: number; grades_synced: boolean }[];
// o cache da API já tem todas as turmas: `only-if-cached` não dá 504
let cachedInApi: boolean;
let pendingSummary: Promise<Response> | undefined;

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    requests = [];
    progress = [
        { synced: 0, total: 2, grades_synced: false },
        { synced: 2, total: 2, grades_synced: true }
    ];
    cachedInApi = false;
    pendingSummary = undefined;
    middleware = {
        onRequest: ({ request }) => {
            const { pathname } = new URL(request.url);
            if (pathname.endsWith('/progress')) {
                requests.push(pathname);
                return Response.json(progress.length > 1 ? progress.shift() : progress[0]);
            }
            if (request.headers.get('Cache-Control') === 'only-if-cached') {
                requests.push(`${pathname}?only-if-cached`);
                return cachedInApi
                    ? Response.json({ year: 2026 })
                    : Response.json({ detail: 'Not cached' }, { status: 504 });
            }
            requests.push(pathname);
            return pendingSummary ?? Response.json({ year: 2026 });
        }
    };
    apiClient.use(middleware);
});

afterEach(() => {
    dom.testing.cleanup();
    client.clear();
    apiClient.eject(middleware);
});

function Probe() {
    const state = useWrappedSummary();
    if (state.status !== 'loading') return <p>{state.status}</p>;
    return (
        <p>{state.progress ? `${state.progress.synced}/${state.progress.total}` : 'contando'}</p>
    );
}

const render = () =>
    dom.testing.render(
        <QueryClientProvider client={client}>
            <Probe />
        </QueryClientProvider>
    );

const wrappedRequests = () => requests.filter((path) => path.endsWith('/me/wrapped'));

test('com o cache da API completo abre sem esperar o progresso', async () => {
    cachedInApi = true;
    const page = render();

    expect(await page.findByText('success')).toBeTruthy();
    expect(requests).toContain('/api/me/wrapped?only-if-cached');
    expect(wrappedRequests()).toEqual([]);
});

test('tenta o cache da API junto com o progresso', async () => {
    const page = render();

    expect(await page.findByText('0/2')).toBeTruthy();
    expect(requests.slice(0, 2).toSorted()).toEqual([
        '/api/me/wrapped/progress',
        '/api/me/wrapped?only-if-cached'
    ]);
});

test('só busca o wrapped depois que todas as turmas sincronizam', async () => {
    const page = render();

    expect(await page.findByText('0/2')).toBeTruthy();
    expect(wrappedRequests()).toEqual([]);
    expect(await page.findByText('success', {}, { timeout: 3000 })).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
});

test('espera as menções sincronizarem mesmo com todas as turmas no cache', async () => {
    progress = [
        { synced: 2, total: 2, grades_synced: false },
        { synced: 2, total: 2, grades_synced: true }
    ];
    const page = render();

    expect(await page.findByText('2/2')).toBeTruthy();
    expect(wrappedRequests()).toEqual([]);
    expect(await page.findByText('success', {}, { timeout: 3000 })).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
});

test('o wrapped pré-carregado vale na aba sem consultar a API de novo', async () => {
    const first = render();
    expect(await first.findByText('success', {}, { timeout: 3000 })).toBeTruthy();
    first.unmount();
    requests = [];

    const second = render();

    expect(second.getByText('success')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toEqual([]);
});

test('wrapped não vai para o cache persistido', async () => {
    const page = render();
    expect(await page.findByText('success', {}, { timeout: 3000 })).toBeTruthy();

    const metas = client
        .getQueryCache()
        .getAll()
        .map((query) => query.meta?.persist);
    expect(metas).toEqual([false, false, false]);
});

test('continua consultando o progresso durante uma sincronização lenta', async () => {
    const initial = { synced: 0, total: 2, grades_synced: false };
    progress = [initial];
    client.setQueryData(wrappedProgressQueryOptions().queryKey, initial);
    await ssrRequest();
    jest.useFakeTimers();
    try {
        const page = render();
        expect(page.getByText('0/2')).toBeTruthy();
        await dom.testing.act(async () => jest.advanceTimersByTime(60_000));
        expect(page.getByText('0/2')).toBeTruthy();
        expect(wrappedRequests()).toEqual([]);

        progress = [{ synced: 2, total: 2, grades_synced: true }];
        await dom.testing.act(async () => jest.advanceTimersByTime(1_000));
        await dom.testing.act(async () => jest.advanceTimersByTime(1));
        await dom.testing.act(async () => jest.advanceTimersByTime(1));
        expect(page.getByText('success')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(1);
    } finally {
        jest.useRealTimers();
    }
});

test('abre o wrapped mesmo quando a busca final demora depois da sincronização', async () => {
    const synced = { synced: 2, total: 2, grades_synced: true };
    progress = [synced];
    client.setQueryData(wrappedProgressQueryOptions().queryKey, synced);
    const pending = Promise.withResolvers<Response>();
    pendingSummary = pending.promise;
    await ssrRequest();
    jest.useFakeTimers();
    try {
        const page = render();
        expect(page.getByText('2/2')).toBeTruthy();
        await dom.testing.act(async () => jest.advanceTimersByTime(60_000));
        expect(page.getByText('2/2')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(1);
        await dom.testing.act(async () => pending.resolve(Response.json({ year: 2026 })));
        await dom.testing.act(async () => jest.advanceTimersByTime(1));
        expect(page.getByText('success')).toBeTruthy();
    } finally {
        pending.resolve(Response.json({ year: 2026 }));
        jest.useRealTimers();
    }
});

test('mostra erro quando a consulta final falha', async () => {
    progress = [{ synced: 2, total: 2, grades_synced: true }];
    pendingSummary = Promise.resolve(Response.json({ detail: 'Falha no resumo' }, { status: 502 }));
    const page = render();

    expect(await page.findByText('error')).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
});
