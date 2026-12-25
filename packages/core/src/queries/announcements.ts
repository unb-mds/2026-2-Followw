import { api } from './api.ts';

export const announcementsQueryOptions = api.queryOptions(
    'get',
    '/announcements',
    { cache: 'no-store' },
    {
        staleTime: 15 * 60_000,
        meta: { persist: false },
        retry: false
    }
);
