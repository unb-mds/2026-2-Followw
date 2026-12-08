import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type FeedPost = components['schemas']['FeedPost'];

export const POSTS_FEED_POLL_INTERVAL = 5_000;

export const latestPostsQueryOptions = api.queryOptions(
    'get',
    '/posts',
    {},
    {
        refetchInterval: (query) => (query.state.data?.updating ? POSTS_FEED_POLL_INTERVAL : false)
    }
);
