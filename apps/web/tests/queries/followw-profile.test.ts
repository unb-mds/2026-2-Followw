import type { FollowwProfile } from '@followw/core/queries/followw-profile.ts';
import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { followwProfileQueryOptions } from '@followw/core/queries/followw-profile.ts';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { clearSession } from '#/queries/auth';

const registration = '251000000';
const profile: FollowwProfile = { displayName: 'Ana', showBadges: true, badges: [] };

describe('perfil no Followw', () => {
    let middleware: Middleware;
    let requests: Request[];
    let response: () => Response;
    let client: QueryClient;

    beforeEach(() => {
        requests = [];
        response = () => Response.json(profile);
        middleware = {
            onRequest: ({ request }) => {
                requests.push(request);
                return response();
            }
        };
        apiClient.use(middleware);
        client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    });

    afterEach(() => {
        client.clear();
        apiClient.eject(middleware);
    });

    test('busca na API com escopo da matrícula', async () => {
        expect(await client.query(followwProfileQueryOptions(registration))).toEqual(profile);
        expect(followwProfileQueryOptions(registration).queryKey).not.toEqual(
            followwProfileQueryOptions('outra-matricula').queryKey
        );
        expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
            '/api/me/profile'
        ]);
    });

    test('sem login resolve vazio sem ir à API', async () => {
        expect(await client.query(followwProfileQueryOptions(null))).toEqual({
            showBadges: true,
            badges: []
        });
        expect(requests).toHaveLength(0);
    });

    test('sessão expirada resolve vazio', async () => {
        response = () => {
            throw new ApiError(401, 'expirada');
        };

        expect(await client.query(followwProfileQueryOptions(registration))).toEqual({
            showBadges: true,
            badges: []
        });
    });

    test('logout apaga o perfil do cache', async () => {
        await client.query(followwProfileQueryOptions(registration));

        await clearSession(client);

        expect(
            client.getQueryData(followwProfileQueryOptions(registration).queryKey)
        ).toBeUndefined();
    });
});
