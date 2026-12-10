import type { ClassroomPost } from '@followw/core/queries/classrooms.ts';
import type { CalendarPost } from '@followw/core/queries/posts.ts';

import { classroomPostsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import {
    calendarPostsQueryOptions,
    POSTS_FEED_POLL_INTERVAL
} from '@followw/core/queries/posts.ts';
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

const SYNC_WAIT_LIMIT = 90_000;

export function useCalendarFeed(classroomIds: readonly string[]) {
    const queryClient = useQueryClient();
    const [timedOutBatch, setTimedOutBatch] = useState<string | null>(null);
    const updatingBatch = useRef<string | null>(null);
    const retryingBatch = useRef<string | null>(null);
    const enabled = classroomIds.length > 0;
    const sortedIds = useMemo(() => classroomIds.toSorted(), [classroomIds]);
    const options = useMemo(() => calendarPostsQueryOptions(sortedIds), [sortedIds]);
    const batch = hashKey(options.queryKey);
    const timedOut = timedOutBatch === batch;
    const feed = useQuery({
        ...options,
        queryFn: async ({ signal }) => {
            const retry = retryingBatch.current === batch;
            if (retry) retryingBatch.current = null;
            const { data } = await apiClient.GET('/posts/calendar', {
                params: {
                    query: { classroom_id: sortedIds, ...(retry ? { retry: true } : {}) }
                },
                signal
            });
            if (!data) throw new Error('Resposta vazia ao consultar o calendário.');
            return data;
        },
        enabled,
        retry: false,
        retryOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        refetchInterval: (query) =>
            !timedOut && !query.state.error && query.state.data?.updating
                ? POSTS_FEED_POLL_INTERVAL
                : false
    });
    const updating = enabled ? feed.data?.updating : undefined;
    const failed = enabled && feed.isError;
    const waiting = updating === true && !failed && !timedOut;

    if (timedOut && updating !== true) setTimedOutBatch(null);

    useEffect(() => {
        if (!waiting) return undefined;
        const timeout = setTimeout(() => setTimedOutBatch(batch), SYNC_WAIT_LIMIT);
        return () => clearTimeout(timeout);
    }, [waiting, batch]);

    const refreshClassroomPosts = useEffectEvent(() => {
        for (const id of classroomIds) {
            void queryClient.invalidateQueries(
                { queryKey: classroomPostsQueryOptions(id).queryKey, exact: true },
                { cancelRefetch: false }
            );
        }
    });

    useEffect(() => {
        const completed = updatingBatch.current === batch && updating === false;
        updatingBatch.current = updating === true ? batch : null;
        if (completed) refreshClassroomPosts();
    }, [updating, batch]);

    const serverItems = enabled ? feed.data?.items : undefined;
    const items = useMemo(() => {
        if (!enabled) return undefined;
        if (serverItems && !updating) return serverItems;
        let merged: Record<string, CalendarPost[]> | undefined;
        for (const id of classroomIds) {
            if (serverItems?.[id]) continue;
            const posts = queryClient.getQueryData<ClassroomPost[]>(
                classroomPostsQueryOptions(id).queryKey
            );
            if (!posts?.length) continue;
            merged ??= { ...serverItems };
            merged[id] = posts;
        }
        return merged ?? serverItems;
    }, [enabled, serverItems, updating, classroomIds, queryClient]);

    return {
        items,
        loading:
            enabled &&
            (feed.isPending || waiting) &&
            !Object.values(items ?? {}).some((posts) => posts.length),
        failed,
        timedOut: updating === true && timedOut,
        error: feed.error,
        fetching: feed.isFetching,
        retry: () => {
            setTimedOutBatch(null);
            retryingBatch.current = batch;
            void feed.refetch();
        }
    };
}
