import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type CalendarPost = components['schemas']['CalendarPost'];
export type FeedPost = components['schemas']['FeedPost'];

export const POSTS_FEED_POLL_INTERVAL = 5_000;

export const calendarPostsQueryOptions = (classroomIds: readonly string[]) =>
    api.queryOptions('get', '/posts/calendar', {
        params: { query: { classroom_id: classroomIds.toSorted() } }
    });

export const latestPostsQueryOptions = api.queryOptions(
    'get',
    '/posts',
    {},
    {
        refetchInterval: (query) => (query.state.data?.updating ? POSTS_FEED_POLL_INTERVAL : false)
    }
);
