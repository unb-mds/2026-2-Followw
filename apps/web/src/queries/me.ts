import type { components } from '@followw/core/queries/schema.gen.ts';
import type { QueryClient } from '@tanstack/react-query';

import { meQueryOptions as profileQueryOptions } from '@followw/core/queries/me.ts';
import { noop, queryOptions } from '@tanstack/react-query';

import { refreshQuery } from '#/queries/refresh.ts';
import { ssrRequest } from '#/queries/ssr.ts';

export type UserProfile = components['schemas']['UserProfile'];

const { queryKey, queryFn } = profileQueryOptions;

// mesmo nome de api/cookies.py
const SESSION_COOKIE = 'refresh_token';

async function hasNoSessionOnServer() {
    const ssr = await ssrRequest();
    return ssr && !ssr.getCookie(SESSION_COOKIE);
}

export async function seedAnonymousProfile(client: QueryClient) {
    if (await hasNoSessionOnServer()) client.setQueryData(queryKey, null);
}

export const meQueryOptions = queryOptions({
    queryKey,
    queryFn: async (context) => {
        // no SSR, sem o cookie da sessão não há conta para consultar
        if (await hasNoSessionOnServer()) return null;
        const user = await queryFn!(context);
        if (!user && context.client.getQueryData(queryKey)) {
            const { clearSession } = await import('#/queries/auth');
            await clearSession(context.client);
        }
        return user;
    }
});

export function needsTranscript(user: UserProfile) {
    return user.level === 'Graduação' && !user.transcript_synced_at && !user.curriculum_sigaa_id;
}

export async function resolvePendingProfile(client: QueryClient, user: UserProfile) {
    // Aguarda uma revalidação comum em voo (ex.: loadQuery vencido) para não descartar o max-age.
    if (client.isFetching({ queryKey, exact: true }))
        await client.query({ ...meQueryOptions, staleTime: 0 }).catch(noop);
    const current = client.getQueryData(queryKey);
    if (current?.registration !== user.registration || !needsTranscript(current))
        return current ?? null;
    // O max-age de sete dias resolve o histórico ausente sem forçar um perfil recente.
    return refreshQuery(client, meQueryOptions, {
        init: { headers: { 'Cache-Control': 'max-age=604800' } }
    });
}
