import { api } from './api.ts';

export const announcementsQueryOptions = api.queryOptions(
    'get',
    '/announcements',
    { cache: 'no-store' },
    {
        meta: { persist: false },
        retry: false
    }
);
