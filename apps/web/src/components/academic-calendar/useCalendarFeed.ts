import { classroomPostsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { latestPostsQueryOptions, POSTS_FEED_POLL_INTERVAL } from '@followw/core/queries/posts.ts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const SYNC_WAIT_LIMIT = 90_000;

export function useCalendarFeed(currentClassroomIds: readonly string[]) {
    const queryClient = useQueryClient();
    const [timedOut, setTimedOut] = useState(false);
    const wasUpdating = useRef(false);
    const enabled = currentClassroomIds.length > 0;
    const feed = useQuery({
        ...latestPostsQueryOptions,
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

    if (timedOut && updating !== true) setTimedOut(false);

    useEffect(() => {
        if (!waiting) return undefined;
        const timeout = setTimeout(() => setTimedOut(true), SYNC_WAIT_LIMIT);
        return () => clearTimeout(timeout);
    }, [waiting]);

    const refreshClassroomPosts = useEffectEvent(() => {
        for (const id of currentClassroomIds) {
            void queryClient.invalidateQueries(
                { queryKey: classroomPostsQueryOptions(id).queryKey, exact: true },
                { cancelRefetch: false }
            );
        }
    });

    useEffect(() => {
        const completed = wasUpdating.current && updating === false;
        wasUpdating.current = updating === true;
        if (completed) refreshClassroomPosts();
    }, [updating]);

    return {
        failed,
        timedOut: updating === true && timedOut,
        error: feed.error,
        fetching: feed.isFetching,
        retry: () => {
            setTimedOut(false);
            void feed.refetch({ cancelRefetch: false });
        }
    };
}
