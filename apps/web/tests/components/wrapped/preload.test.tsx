import type { WrappedProgress } from '@followw/core/queries/wrapped.ts';
import type { Middleware } from 'openapi-fetch';

import { useWrappedSummary } from '@followw/core/lib/wrapped.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, jest, test } from 'bun:test';

import { WrappedPreload } from '#/components/wrapped/WrappedPreload';
import { ssrRequest } from '#/queries/ssr';

import { useDom } from '../../helpers/dom';

const dom = useDom();
let client: QueryClient;
let middleware: Middleware;
let requests: string[];
const initial = { synced: 0, total: 2, grades_synced: false };
const synced = { synced: 2, total: 2, grades_synced: true };
let progress: WrappedProgress[];
// o cache da API já tem todas as turmas: `only-if-cached` não dá 504
let cachedInApi: boolean;
let partial = false;
let pendingSummary: Promise<Response> | undefined;
let progressFailure: number | undefined;

beforeEach(async () => {
    await ssrRequest();
    jest.useFakeTimers();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    requests = [];
    progress = [initial, synced];
    cachedInApi = false;
    partial = false;
    pendingSummary = undefined;
    progressFailure = undefined;
    middleware = {
        onRequest: ({ request }) => {
            const { pathname } = new URL(request.url);
            if (pathname.endsWith('/progress')) {
                requests.push(pathname);
                if (progressFailure) throw new ApiError(progressFailure, 'Falha');
                return Response.json(progress.length > 1 ? progress.shift() : progress[0]);
            }
            if (request.headers.get('Cache-Control') === 'only-if-cached') {
                requests.push(`${pathname}?only-if-cached`);
                return cachedInApi
                    ? Response.json({ year: 2026, partial_members: partial })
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
    focusManager.setFocused(undefined);
    jest.useRealTimers();
});

function Probe() {
    const state = useWrappedSummary();
    if (state.status === 'error' && state.processing) return <p>processamento</p>;
    if (state.status !== 'loading') return <p>{state.status}</p>;
    return (
        <p>{state.progress ? `${state.progress.synced}/${state.progress.total}` : 'contando'}</p>
    );
}

const wrappedRequests = () => requests.filter((path) => path.endsWith('/me/wrapped'));
const progressRequests = () => requests.filter((path) => path.endsWith('/progress'));

async function advance(ms: number) {
    await dom.testing.act(async () => jest.advanceTimersByTime(ms));
    // O React Query notifica primeiro o progresso e depois o resumo.
    await dom.testing.act(async () => jest.advanceTimersByTime(1));
    await dom.testing.act(async () => jest.advanceTimersByTime(1));
}

async function render(content = <Probe />) {
    const page = dom.testing.render(
        <QueryClientProvider client={client}>{content}</QueryClientProvider>
    );
    await advance(0);
    return page;
}

test('com o cache da API completo abre sem esperar o progresso', async () => {
    cachedInApi = true;
    const page = await render();
    expect(page.getByText('success')).toBeTruthy();
    expect(requests).toContain('/api/me/wrapped?only-if-cached');
    expect(wrappedRequests()).toEqual([]);
});

test('tenta o cache da API junto com o progresso', async () => {
    const page = await render();
    expect(page.getByText('0/2')).toBeTruthy();
    expect(requests.slice(0, 2).toSorted()).toEqual([
        '/api/me/wrapped/progress',
        '/api/me/wrapped?only-if-cached'
    ]);
});

test.each([initial, { ...initial, synced: 2 }])(
    'espera turmas e menções antes de buscar o resumo com $synced turmas em cache',
    async (start) => {
        progress = [start, synced];
        const page = await render();
        expect(page.getByText(`${start.synced}/2`)).toBeTruthy();
        expect(wrappedRequests()).toEqual([]);
        await advance(1_000);
        expect(page.getByText('success')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(1);
    }
);

test('o wrapped pré-carregado vale na aba sem consultar a API de novo', async () => {
    progress = [synced];
    const first = await render(<WrappedPreload />);
    expect(wrappedRequests()).toHaveLength(1);
    first.unmount();
    requests = [];
    const second = await render();
    expect(second.getByText('success')).toBeTruthy();
    expect(requests).toEqual([]);
});

test.each([true, false])(
    'revalida apenas o parcial ao reabrir após cinco minutos (cache da API %s)',
    async (cache) => {
        progress = [synced];
        cachedInApi = cache;
        partial = true;
        pendingSummary = Promise.resolve(Response.json({ year: 2026, partial_members: true }));
        const first = await render();
        expect(first.getByText('success')).toBeTruthy();
        first.unmount();

        pendingSummary = undefined;
        partial = false;
        const before = wrappedRequests().length;
        await advance(299_000);
        const stillFresh = await render();
        expect(stillFresh.getByText('success')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(before);
        stillFresh.unmount();

        await advance(1_000);
        const refreshed = await render();
        expect(refreshed.getByText('success')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(before + 1);
        refreshed.unmount();

        await advance(301_000);
        const complete = await render();
        expect(complete.getByText('success')).toBeTruthy();
        expect(wrappedRequests()).toHaveLength(before + 1);
    }
);

test.each([true, false])(
    'mantém o parcial durante falha de revalidação e recupera depois (cache %s)',
    async (cache) => {
        progress = [synced];
        cachedInApi = cache;
        partial = true;
        pendingSummary = Promise.resolve(Response.json({ year: 2026, partial_members: true }));
        const first = await render();
        expect(first.getByText('success')).toBeTruthy();
        first.unmount();

        pendingSummary = Promise.resolve(Response.json({}, { status: 502 }));
        await advance(300_000);
        const failed = await render();
        expect(failed.getByText('success')).toBeTruthy();
        failed.unmount();

        pendingSummary = undefined;
        partial = false;
        const recovered = await render();
        expect(recovered.getByText('success')).toBeTruthy();
        recovered.unmount();

        const count = requests.length;
        await advance(301_000);
        const done = await render();
        expect(done.getByText('success')).toBeTruthy();
        expect(requests).toHaveLength(count);
    }
);

test.each([true, false])(
    'parcial pendente renova a pausa sem forçar o resumo (cache %s)',
    async (cache) => {
        progress = [synced];
        cachedInApi = cache;
        partial = true;
        pendingSummary = Promise.resolve(Response.json({ year: 2026, partial_members: true }));
        const first = await render();
        first.unmount();

        requests = [];
        progress = [initial];
        await advance(300_000);
        const page = await render();
        expect(page.getByText('success')).toBeTruthy();
        page.unmount();
        await advance(10_000);
        await render();
        expect(progressRequests()).toHaveLength(1);
        expect(wrappedRequests()).toHaveLength(0);
    }
);

test('pré-carregamento não revalida o parcial em segundo plano', async () => {
    cachedInApi = true;
    partial = true;
    await render(<WrappedPreload />);
    const count = requests.length;
    await advance(600_000);
    expect(requests).toHaveLength(count);
});

test('wrapped não vai para o cache persistido', async () => {
    const page = await render();
    await advance(1_000);
    expect(page.getByText('success')).toBeTruthy();
    const metas = client
        .getQueryCache()
        .getAll()
        .map((query) => query.meta?.persist);
    expect(metas).toEqual([false, false, false]);
});

test('o pré-carregamento deixa a consulta periódica para a página', async () => {
    const preload = await render(<WrappedPreload />);
    await advance(30_000);
    expect(progressRequests()).toHaveLength(1);
    expect(wrappedRequests()).toHaveLength(0);
    preload.unmount();

    const page = await render();
    await advance(1_000);
    expect(page.getByText('success')).toBeTruthy();
});

test.each([
    [409, 'processamento'],
    [502, 'error']
] as const)(
    'encerra as consultas após receber progresso e falhar com %i',
    async (status, estado) => {
        const page = await render();
        expect(page.getByText('0/2')).toBeTruthy();
        progressFailure = status;
        await advance(1_000);
        expect(page.getByText(estado)).toBeTruthy();
        await advance(30_000);
        expect(progressRequests()).toHaveLength(2);
    }
);

test('para de consultar quando o progresso fica parado por dois minutos', async () => {
    progress = [initial];
    const page = await render();
    await advance(120_000);
    expect(page.getByText('error')).toBeTruthy();
    const count = progressRequests().length;
    await advance(30_000);
    expect(progressRequests()).toHaveLength(count);
});

test('retoma a sincronização sem erro após três minutos com a aba oculta', async () => {
    const page = await render();
    dom.testing.act(() => focusManager.setFocused(false));
    await advance(180_000);
    expect(progressRequests()).toHaveLength(1);
    expect(page.getByText('0/2')).toBeTruthy();

    dom.testing.act(() => focusManager.setFocused(true));
    await advance(1_000);
    expect(page.getByText('success')).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
});

test('o avanço reinicia a contagem durante uma sincronização lenta', async () => {
    progress = [initial];
    const page = await render();
    await advance(60_000);
    expect(page.getByText('0/2')).toBeTruthy();
    progress = [{ ...initial, synced: 1 }];
    await advance(1_000);
    await advance(60_000);
    expect(page.getByText('1/2')).toBeTruthy();
    expect(wrappedRequests()).toEqual([]);
    progress = [synced];
    await advance(1_000);
    expect(page.getByText('success')).toBeTruthy();
});

test('abre o wrapped mesmo quando a busca final demora depois da sincronização', async () => {
    progress = [synced];
    const pending = Promise.withResolvers<Response>();
    pendingSummary = pending.promise;
    const page = await render();
    await advance(180_000);
    expect(page.getByText('2/2')).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
    pending.resolve(Response.json({ year: 2026 }));
    await advance(0);
    expect(page.getByText('success')).toBeTruthy();
});

test('mostra erro quando a consulta final falha', async () => {
    progress = [synced];
    pendingSummary = Promise.resolve(Response.json({ detail: 'Falha no resumo' }, { status: 502 }));
    const page = await render();
    expect(page.getByText('error')).toBeTruthy();
    expect(wrappedRequests()).toHaveLength(1);
});
