import type { PropsWithChildren } from 'react';

import { classroomPostsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { latestPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, jest, test } from 'bun:test';

import { useCalendarFeed } from '#/components/academic-calendar/useCalendarFeed';

import { useDom } from '../../helpers/dom';

const dom = useDom();

async function advance(ms: number) {
    await dom.testing.act(async () => {
        jest.advanceTimersByTime(ms);
    });
}

function renderFeed() {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const wrapper = ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    client.setQueryData(latestPostsQueryOptions.queryKey, { items: [], updating: true });
    const postsKey = classroomPostsQueryOptions('1').queryKey;
    client.setQueryData(postsKey, []);

    const view = dom.testing.renderHook(() => useCalendarFeed(['1']), { wrapper });
    return { client, postsKey, ...view };
}

test('sair do calendário durante a sincronização não invalida os posts da turma', () => {
    const { client, postsKey, unmount } = renderFeed();
    try {
        unmount();
        expect(client.getQueryState(postsKey)?.isInvalidated).toBe(false);
    } finally {
        client.clear();
    }
});

test('para de consultar quando a sincronização excede o limite e permite tentar de novo', async () => {
    let calls = 0;
    let updating = true;
    const middleware = {
        onRequest: () => {
            calls += 1;
            return Response.json({ items: [], updating });
        }
    };
    apiClient.use(middleware);
    focusManager.setFocused(true);
    jest.useFakeTimers();
    const { client, result, unmount } = renderFeed();
    try {
        await advance(5_000);
        expect(calls).toBe(1);
        await advance(85_000);
        expect(result.current.timedOut).toBe(true);
        const callsAtTimeout = calls;
        await advance(30_000);
        expect(calls).toBe(callsAtTimeout);

        updating = false;
        dom.testing.act(() => result.current.retry());
        await advance(0);
        expect(calls).toBe(callsAtTimeout + 1);
        expect(result.current.timedOut).toBe(false);
    } finally {
        unmount();
        client.clear();
        jest.useRealTimers();
        focusManager.setFocused(undefined);
        apiClient.eject(middleware);
    }
});
