import { useQueryClient } from '@tanstack/react-query';

import type { OwnedBadge } from './followw-profile.ts';
import type { components } from './schema.gen.ts';

import { api } from './api.ts';
import { followwProfileQueryOptions } from './followw-profile.ts';
import { meQueryOptions } from './me.ts';

export type WrappedSummary = components['schemas']['Wrapped'];
export type WrappedProgress = components['schemas']['WrappedProgress'];

// a retrospectiva não muda durante a visita: vale até fechar a aba, sem ir ao disco
const SESSION_ONLY = { staleTime: Infinity, meta: { persist: false } } as const;

// O Safari pode enviar no-cache sem um cabeçalho explícito, forçando revalidação no SIGAA.
const NO_HTTP_CACHE = {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-store' }
} as const;

export const wrappedQueryOptions = () =>
    api.queryOptions('get', '/me/wrapped', NO_HTTP_CACHE, SESSION_ONLY);

// tentativa que não vai ao SIGAA: com alguma turma fora do cache, a API devolve 504
export const wrappedCachedQueryOptions = () =>
    api.queryOptions(
        'get',
        '/me/wrapped',
        {
            cache: 'no-store',
            headers: { 'Cache-Control': 'only-if-cached' }
        },
        { ...SESSION_ONLY, retry: false }
    );

export const wrappedProgressQueryOptions = () =>
    api.queryOptions('get', '/me/wrapped/progress', NO_HTTP_CACHE, { meta: { persist: false } });

export const isWrappedSynced = (progress: WrappedProgress | undefined) =>
    progress !== undefined && progress.synced >= progress.total && progress.grades_synced;

/**
 * Resgata o emblema do Wrapped. A retrospectiva no cache passa a dizer que já houve resgate,
 * e o perfil busca os emblemas de novo.
 */
export function useClaimWrappedBadge(onClaimed?: (badge: OwnedBadge) => void) {
    const queryClient = useQueryClient();
    return api.useMutation('post', '/me/wrapped/badge', {
        onSuccess: (badge) => {
            if (badge) onClaimed?.(badge);
            for (const { queryKey } of [wrappedQueryOptions(), wrappedCachedQueryOptions()])
                queryClient.setQueryData(
                    queryKey,
                    (data) => data && { ...data, badge_claimed: true, claimed_badge: badge }
                );
            const user = queryClient.getQueryData(meQueryOptions.queryKey);
            if (!user) return;
            void queryClient.invalidateQueries({
                queryKey: followwProfileQueryOptions(user.registration).queryKey
            });
        }
    });
}
