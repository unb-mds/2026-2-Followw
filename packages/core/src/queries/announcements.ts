import { useQueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type Announcement = components['schemas']['Announcement'];
export type AnnouncementButton = components['schemas']['AnnouncementButton'];
export type AnnouncementMedia = components['schemas']['AnnouncementMedia'];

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

/** Marca o aviso como lido e o tira da lista na hora; se falhar, ele volta na próxima consulta. */
export function useReadAnnouncement() {
    const queryClient = useQueryClient();
    const { queryKey } = announcementsQueryOptions;
    return api.useMutation('post', '/announcements/{announcement_id}/read', {
        onMutate: async ({ params }) => {
            // uma consulta em voo traria o aviso de volta
            await queryClient.cancelQueries({ queryKey });
            queryClient.setQueryData<Announcement[]>(queryKey, (previous) =>
                previous?.filter(({ id }) => id !== params.path.announcement_id)
            );
        }
    });
}
