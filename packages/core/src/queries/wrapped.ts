import type { components } from './schema.gen.ts';

import { api } from './api.ts';

export type WrappedSummary = components['schemas']['Wrapped'];

export const wrappedQueryOptions = (year: number) =>
    api.queryOptions(
        'get',
        '/me/wrapped',
        { params: { query: { year } }, cache: 'no-store' },
        { refetchOnMount: 'always' }
    );
