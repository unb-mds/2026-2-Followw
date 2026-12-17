import type { components } from './schema.gen.ts';

import { api } from './api.ts';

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
