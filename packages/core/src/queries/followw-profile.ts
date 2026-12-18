import { queryOptions, useQueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { ApiError } from './errors.ts';
import { meQueryOptions } from './me.ts';

export type FollowwProfile = components['schemas']['FollowwProfile'];
export type FollowwProfilePatch = components['schemas']['FollowwProfilePatch'];
export type OwnedBadge = components['schemas']['OwnedBadge'];

const EMPTY_PROFILE: FollowwProfile = { showBadges: true, badges: [] };
const { queryKey, queryFn } = api.queryOptions('get', '/me/profile');

/** Nome de exibição e emblemas; sem login resolve vazio sem ir à API. */
export const followwProfileQueryOptions = (registration: string | null) =>
    queryOptions({
        queryKey: [...queryKey, registration] as const,
        queryFn: async (context) => {
            if (!registration) return EMPTY_PROFILE;
            try {
                return (await queryFn({ ...context, queryKey })) ?? EMPTY_PROFILE;
            } catch (error) {
                if (!(error instanceof ApiError && error.isUnauthorized)) throw error;
                return EMPTY_PROFILE;
            }
        }
    });

export function useUpdateFollowwProfile() {
    const queryClient = useQueryClient();
    return api.useMutation('patch', '/me/profile', {
        onSuccess: (data) => {
            const user = queryClient.getQueryData(meQueryOptions.queryKey);
            if (!data || !user) return;
            queryClient.setQueryData(followwProfileQueryOptions(user.registration).queryKey, data);
        }
    });
}
