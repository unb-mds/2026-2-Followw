import type { FollowwProfile } from '@followw/core/queries/followw-profile.ts';

import { followwProfileQueryOptions } from '@followw/core/queries/followw-profile.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';

import { meQueryOptions } from '#/queries/me';

const EMPTY_PROFILE: FollowwProfile = { showBadges: true, badges: [] };

export function useFollowwProfile(): FollowwProfile {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { data } = useQuery(followwProfileQueryOptions(user?.registration ?? null));
    return data ?? EMPTY_PROFILE;
}
