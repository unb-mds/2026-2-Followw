import { useOnline } from '@followw/core/lib/online.ts';
import { api } from '@followw/core/queries/api.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { usePostHog } from '@posthog/react';
import { type Query, type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { clearOfflineData } from '#/integrations/offline/storage';
import { clearAccountStorage } from '#/lib/local-storage';
import { meQueryOptions, needsTranscript, resolvePendingProfile } from '#/queries/me.ts';

// todo o cache é apagado no logout; só o /me fica a cargo de quem chama
const isAccountQuery = ({ queryKey: [, path] }: Query) => path !== '/me';
let sessionRefresh: AbortController | undefined;
// por matrícula: outra conta na mesma aba também renova
let refreshedRegistration: string | undefined;

function clearUserData(queryClient: QueryClient) {
    sessionRefresh?.abort();
    refreshedRegistration = undefined;
    const cleared = clearOfflineData();
    clearAccountStorage();
    queryClient.removeQueries({ predicate: isAccountQuery });
    return cleared;
}

// um canal só por aba: ele não recebe as próprias mensagens
let sessionChannel: BroadcastChannel | undefined;

function getSessionChannel() {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return undefined;
    sessionChannel ??= new BroadcastChannel('followw:session');
    return sessionChannel;
}

/** Por padrão avisa as outras abas só se havia sessão: os 401 seguintes não ecoam entre elas. */
export function clearSession(
    queryClient: QueryClient,
    { notifyTabs }: { notifyTabs?: boolean } = {}
) {
    const notify = notifyTabs ?? Boolean(queryClient.getQueryData(meQueryOptions.queryKey));
    const cleared = clearUserData(queryClient);
    queryClient.setQueryData(meQueryOptions.queryKey, null);
    // senão outra aba aberta regrava o cache offline da conta que saiu
    if (notify) getSessionChannel()?.postMessage('ended');
    return cleared;
}

/** Encerra a sessão nesta aba quando outra sai ou exclui os dados. */
export function useSessionEndedElsewhere() {
    const queryClient = useQueryClient();
    const posthog = usePostHog();
    useEffect(() => {
        const channel = getSessionChannel();
        if (!channel) return undefined;
        const end = () => {
            posthog.reset();
            void clearSession(queryClient, { notifyTabs: false });
        };
        channel.addEventListener('message', end);
        return () => channel.removeEventListener('message', end);
    }, [queryClient, posthog]);
}

/** O login deu certo, mas o /me seguinte não levou os cookies que ele gravou. */
export class SessionNotStoredError extends Error {
    constructor() {
        super('O navegador não guardou os cookies do login');
        this.name = 'SessionNotStoredError';
    }
}

/** Troca os dados da conta anterior pelo perfil da nova; falha se ele não vier. */
export async function startSession(queryClient: QueryClient) {
    await clearUserData(queryClient);
    // um /me em voo saiu sem os cookies do login, e o `query` o reaproveitaria
    await queryClient.cancelQueries({ queryKey: meQueryOptions.queryKey });
    const user = await queryClient.query({ ...meQueryOptions, staleTime: 0 });
    if (!user) throw new SessionNotStoredError();
    return user;
}

export function useLogin() {
    const queryClient = useQueryClient();
    const posthog = usePostHog();
    // retorna a promise para o login seguir pendente até o perfil chegar
    return api.useMutation('post', '/auth/sigaa', {
        onSuccess: async () => {
            try {
                await startSession(queryClient);
            } catch (error) {
                if (error instanceof SessionNotStoredError) posthog.capture('login_session_lost');
                throw error;
            }
        }
    });
}

/** Saída pedida pela pessoa. `onEnded` roda antes de o cache sumir: a tela seguinte não aparece sem conta. */
function useSessionEnd(onEnded?: () => void) {
    const queryClient = useQueryClient();
    const posthog = usePostHog();
    return {
        onMutate: async () => {
            sessionRefresh?.abort();
            await queryClient.cancelQueries();
        },
        onSuccess: () => {
            onEnded?.();
            posthog.reset();
            return clearSession(queryClient);
        }
    };
}

export function useLogout(onLoggedOut?: () => void) {
    return api.useMutation('delete', '/auth/sigaa', useSessionEnd(onLoggedOut));
}

/** Exclui os dados da conta; a API também encerra a sessão. */
export function useDeleteAccountData(onDeleted: () => void) {
    return api.useMutation('delete', '/me/data', useSessionEnd(onDeleted));
}

export function useSessionRefresh(enabled = true) {
    const queryClient = useQueryClient();
    const { data: user } = useQuery({ ...meQueryOptions, enabled });
    const online = useOnline();

    useEffect(() => {
        if (!enabled || !user || !online || refreshedRegistration === user.registration) return;
        refreshedRegistration = user.registration;
        const controller = new AbortController();
        sessionRefresh = controller;
        apiClient
            .POST('/auth/sigaa/refresh', { signal: controller.signal })
            .then(() =>
                needsTranscript(user) && !controller.signal.aborted
                    ? resolvePendingProfile(queryClient, user)
                    : user
            )
            .catch((error: unknown) => {
                if (!controller.signal.aborted && error instanceof ApiError && error.isUnauthorized)
                    void clearSession(queryClient);
            })
            .finally(() => {
                if (sessionRefresh === controller) sessionRefresh = undefined;
            });
    }, [enabled, user, online, queryClient]);
}
