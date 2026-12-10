import type { ClassroomPost } from '@followw/core/queries/classrooms.ts';
import type { PropsWithChildren } from 'react';

import { classroomPostsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { calendarPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, jest, test } from 'bun:test';

import { useCalendarFeed } from '#/components/academic-calendar/useCalendarFeed';
import { ssrRequest } from '#/queries/ssr';

import { useDom } from '../../helpers/dom';

const dom = useDom();

async function advance(ms: number) {
    await dom.testing.act(async () => {
        jest.advanceTimersByTime(ms);
    });
}

test('preserva a prova local até confirmar a turma vazia e limita o tempo de espera', async () => {
    const prova: ClassroomPost = {
        id: 'assessment:1',
        type: 'assessment',
        title: 'Prova local',
        attachments: []
    };
    const requests: URL[] = [];
    let updating = true;
    const middleware = {
        onRequest: ({ request }: { request: Request }) => {
            requests.push(new URL(request.url));
            return Response.json({ items: { '1': [] }, updating });
        }
    };
    await ssrRequest();
    apiClient.use(middleware);
    focusManager.setFocused(true);
    jest.useFakeTimers();
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(calendarPostsQueryOptions(['1']).queryKey, { items: {}, updating: true });
    client.setQueryData(classroomPostsQueryOptions('1').queryKey, [prova]);
    const wrapper = ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, unmount } = dom.testing.renderHook(() => useCalendarFeed(['1']), { wrapper });
    try {
        expect(result.current.items?.['1']).toEqual([prova]);
        await advance(5_000);
        expect(requests).toHaveLength(1);
        await advance(85_000);
        expect(result.current.items?.['1']).toEqual([]);
        expect(result.current.timedOut).toBe(true);
        expect(requests.every((url) => !url.searchParams.has('retry'))).toBe(true);
        const callsAtTimeout = requests.length;
        await advance(30_000);
        expect(requests).toHaveLength(callsAtTimeout);
        expect(client.getQueryState(classroomPostsQueryOptions('1').queryKey)?.isInvalidated).toBe(
            false
        );

        updating = false;
        await dom.testing.act(async () => {
            result.current.retry();
            await client
                .getQueryCache()
                .find({ queryKey: calendarPostsQueryOptions(['1']).queryKey })?.promise;
        });
        expect(requests).toHaveLength(callsAtTimeout + 1);
        expect(requests.at(-1)?.searchParams.get('retry')).toBe('true');
        expect(result.current.timedOut).toBe(false);
        expect(result.current.fetching).toBe(false);
        expect(client.getQueryState(classroomPostsQueryOptions('1').queryKey)?.isInvalidated).toBe(
            true
        );
    } finally {
        unmount();
        client.clear();
        jest.useRealTimers();
        focusManager.setFocused(undefined);
        apiClient.eject(middleware);
    }
});
