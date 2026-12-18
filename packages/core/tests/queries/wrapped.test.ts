import type { Middleware } from 'openapi-fetch';

import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import { apiClient } from '../../src/queries/client.ts';
import {
    wrappedCachedQueryOptions,
    wrappedProgressQueryOptions,
    wrappedQueryOptions
} from '../../src/queries/wrapped.ts';

test('consulta o Wrapped sem armazenamento HTTP nem revalidação forçada no SIGAA', async () => {
    const client = new QueryClient();
    const requests: Request[] = [];
    const middleware: Middleware = {
        onRequest({ request }) {
            requests.push(request);
            return Response.json({});
        }
    };
    apiClient.use(middleware);

    try {
        await client.query(wrappedCachedQueryOptions());
        await client.query(wrappedProgressQueryOptions());
        await client.query(wrappedQueryOptions());
    } finally {
        apiClient.eject(middleware);
        client.clear();
    }

    expect(requests.map((request) => request.cache)).toEqual(['no-store', 'no-store', 'no-store']);
    expect(requests.map((request) => request.headers.get('Cache-Control'))).toEqual([
        'only-if-cached',
        'no-store',
        'no-store'
    ]);
});
