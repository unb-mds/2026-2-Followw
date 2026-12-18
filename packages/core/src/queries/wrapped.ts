import { useQueryClient } from '@tanstack/react-query';

import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { followwProfileQueryOptions } from './followw-profile.ts';
import { meQueryOptions } from './me.ts';

export type WrappedSummary = components['schemas']['Wrapped'];
export type WrappedProgress = components['schemas']['WrappedProgress'];

// a retrospectiva não muda durante a visita: vale até fechar a aba, sem ir ao disco
const SESSION_ONLY = { staleTime: Infinity, meta: { persist: false } } as const;

export const wrappedQueryOptions = (year: number) =>
    api.queryOptions(
        'get',
        '/me/wrapped',
        { params: { query: { year } }, cache: 'no-store' },
        SESSION_ONLY
    );

// tentativa que não vai ao SIGAA: com alguma turma fora do cache, a API devolve 504
export const wrappedCachedQueryOptions = (year: number) =>
    api.queryOptions(
        'get',
        '/me/wrapped',
        {
            params: { query: { year } },
            cache: 'no-store',
            headers: { 'Cache-Control': 'only-if-cached' }
        },
        { ...SESSION_ONLY, retry: false }
    );

export const wrappedProgressQueryOptions = (year: number) =>
    api.queryOptions(
        'get',
        '/me/wrapped/progress',
        { params: { query: { year } }, cache: 'no-store' },
        { meta: { persist: false } }
    );

export const isWrappedSynced = (progress: WrappedProgress | undefined) =>
    progress !== undefined && progress.synced >= progress.total && progress.grades_synced;

/**
 * Resgata o emblema do Wrapped. A retrospectiva no cache passa a dizer que já houve resgate,
 * e o perfil busca os emblemas de novo.
 */
export function useClaimWrappedBadge(year: number) {
    const queryClient = useQueryClient();
    return api.useMutation('post', '/me/wrapped/badge', {
        onSuccess: () => {
            for (const { queryKey } of [wrappedQueryOptions(year), wrappedCachedQueryOptions(year)])
                queryClient.setQueryData(
                    queryKey,
                    (data) => data && { ...data, badge_claimed: true }
                );
            const user = queryClient.getQueryData(meQueryOptions.queryKey);
            if (!user) return;
            void queryClient.invalidateQueries({
                queryKey: followwProfileQueryOptions(user.registration).queryKey
            });
        }
    });
}
