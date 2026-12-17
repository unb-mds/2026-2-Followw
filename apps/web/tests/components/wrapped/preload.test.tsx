import type { Middleware } from 'openapi-fetch';

import { useWrappedSummary } from '@followw/core/lib/wrapped.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test } from 'bun:test';

import { useDom } from '../../helpers/dom';

const dom = useDom();
let client: QueryClient;
let middleware: Middleware;
let requests: string[];
let progress: { synced: number; total: number; grades_synced: boolean }[];
// o cache da API já tem todas as turmas: `only-if-cached` não dá 504
let cachedInApi: boolean;

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    requests = [];
    progress = [
        { synced: 0, total: 2, grades_synced: false },
        { synced: 2, total: 2, grades_synced: true }
    ];
    cachedInApi = false;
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
            return Response.json({ year: 2026 });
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
    const state = useWrappedSummary(2026);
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
