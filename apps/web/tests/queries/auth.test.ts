import type { components } from '@followw/core/queries/schema.gen.ts';
import type { Middleware } from 'openapi-fetch';

import {
    classroomPostsQueryOptions,
    classroomsQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { menuQueryOptions } from '@followw/core/queries/restaurant.ts';
import { QueryClientProvider, noop, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { posthog } from 'posthog-js';
import { createElement, type ReactNode } from 'react';

import { getContext } from '#/integrations/tanstack-query/root-provider.tsx';
import {
    SessionNotStoredError,
    clearSession,
    startSession,
    useLogin,
    useLogout,
    useSessionEndedElsewhere,
    useSessionRefresh
} from '#/queries/auth.ts';
import { meQueryOptions } from '#/queries/me.ts';

import { useDom } from '../helpers/dom';

const user: components['schemas']['UserProfile'] = {
    name: 'Fulano',
    registration: '251000000',
    photo: null,
    bio: null,
    unit: { id: 673, code: 'FCTE', name: 'CAMPUS UNB GAMA' },
    course: { id: 1, name: 'Engenharia de Software', shift: 'DIURNO' },
    entry_semester: null,
    transcript_synced_at: '2026-10-06T00:00:00Z',
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

describe('clearSession', () => {
    afterEach(() => {
        Reflect.deleteProperty(globalThis, 'caches');
    });

    test('a promise só resolve depois de apagar o cache de páginas', async () => {
        const deleted: string[] = [];
        Object.defineProperty(globalThis, 'caches', {
            configurable: true,
            value: {
                keys: async () => ['followw-pages-x', 'outro-cache'],
                delete: async (name: string) => deleted.push(name)
            }
        });
        const { queryClient } = getContext();

        await clearSession(queryClient);

        expect(deleted).toEqual(['followw-pages-x']);
    });

    test('zera o usuário e remove as turmas do cache', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(classroomsQueryOptions.queryKey, []);

        await clearSession(queryClient);

        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull();
        expect(queryClient.getQueryState(classroomsQueryOptions.queryKey)).toBeUndefined();
    });

    test('remove todos os dados da conta, inclusive os públicos', async () => {
        const { queryClient } = getContext();
        const posts = classroomPostsQueryOptions('turma-1').queryKey;
        const menu = menuQueryOptions({ date: '2026-10-06' }).queryKey;
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(posts, []);
        queryClient.setQueryData(menu, []);

        await clearSession(queryClient);

        expect(queryClient.getQueryState(posts)).toBeUndefined();
        expect(queryClient.getQueryState(menu)).toBeUndefined();
    });

    test('remove também queries com chave fora do padrão da API', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(['avulsa'], 'dado da conta');

        await clearSession(queryClient);

        expect(queryClient.getQueryState(['avulsa'])).toBeUndefined();
    });

    test('cancela o fetch em andamento das queries da conta', async () => {
        const { queryClient } = getContext();
        let signal: AbortSignal | undefined;
        void queryClient
            .query({
                queryKey: classroomsQueryOptions.queryKey,
                queryFn: (context) => {
                    signal = context.signal;
                    return new Promise(noop);
                }
            })
            .catch(noop);

        await clearSession(queryClient);

        expect(signal?.aborted).toBe(true);
    });

    test('roda quando uma query autenticada volta 401', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);

        await queryClient
            .query({
                queryKey: classroomsQueryOptions.queryKey,
                queryFn: () => Promise.reject(new ApiError(401, 'expirada'))
            })
            .catch(noop);

        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull();
    });

    test('mantém a sessão em erros que não são 401', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);

        await queryClient
            .query({
                queryKey: classroomsQueryOptions.queryKey,
                queryFn: () => Promise.reject(new ApiError(404, 'não achou')),
                retry: false
            })
            .catch(noop);

        expect(queryClient.getQueryData(meQueryOptions.queryKey)).not.toBeNull();
    });
});

describe('startSession', () => {
    let middleware: Middleware | undefined;

    // devolve o corpo, ou falha como o errorHandlingMiddleware faria
    function respond(response: () => Response | ApiError) {
        middleware = {
            onRequest: () => {
                const result = response();
                if (result instanceof ApiError) throw result;
                return result;
            }
        };
        apiClient.use(middleware);
    }

    afterEach(() => {
        if (middleware) apiClient.eject(middleware);
    });

    test('busca o perfil de novo mesmo com o /me nulo em cache', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, null);
        respond(() => Response.json(user));

        expect(await startSession(queryClient)).toEqual(user);
        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toEqual(user);
    });

    test('não reaproveita um /me que saiu antes dos cookies do login', async () => {
        const { queryClient } = getContext();
        let release: () => void = noop;
        let markStarted: () => void = noop;
        const started = new Promise<void>((resolve) => (markStarted = resolve));
        let calls = 0;
        middleware = {
            onRequest: async () => {
                calls += 1;
                if (calls > 1) {
                    release();
                    return Response.json(user);
                }
                markStarted();
                await new Promise<void>((resolve) => {
                    release = resolve;
                    setTimeout(resolve, 100);
                });
                throw new ApiError(401, 'Not authenticated');
            }
        };
        apiClient.use(middleware);

        // ex.: refetch ao voltar o foco enquanto o POST do login ainda não respondeu
        const stale = queryClient.query({ ...meQueryOptions, staleTime: 0 }).catch(noop);
        await started;

        expect(await startSession(queryClient)).toEqual(user);
        await stale;
        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toEqual(user);
    });

    test('falha se o /me logo após o login ainda vier sem sessão', async () => {
        const { queryClient } = getContext();
        respond(() => new ApiError(401, 'Not authenticated'));

        const error = await startSession(queryClient).catch((reason: unknown) => reason);
        expect(error).toBeInstanceOf(SessionNotStoredError);
    });

    test('repassa a falha do SIGAA em vez de seguir deslogado', async () => {
        const { queryClient } = getContext();
        respond(() => new ApiError(502, 'SIGAA is unavailable'));

        const error = await startSession(queryClient).catch((reason: unknown) => reason);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe('hooks de sessão', () => {
    const dom = useDom();
    let middleware: Middleware;
    let requests: Request[];
    let response: () => Response | ApiError;

    beforeEach(() => {
        requests = [];
        response = () => Response.json(null);
        middleware = {
            onRequest: ({ request }) => {
                requests.push(request);
                const result = response();
                if (result instanceof ApiError) throw result;
                return result;
            }
        };
        apiClient.use(middleware);
    });

    afterEach(() => {
        dom.testing.cleanup();
        apiClient.eject(middleware);
        onlineManager.setOnline(true);
    });

    function renderHook<T>(hook: () => T, registration = user.registration, profile = user) {
        const { queryClient } = getContext();
        const account: typeof user = { ...profile, registration };
        queryClient.setQueryData(meQueryOptions.queryKey, account);
        const wrapper = ({ children }: { children: ReactNode }) =>
            createElement(QueryClientProvider, { client: queryClient }, children);
        return { queryClient, ...dom.testing.renderHook(hook, { wrapper }) };
    }

    const paths = () => requests.map((r) => `${r.method} ${new URL(r.url).pathname}`);

    test('401 do perfil com a conta em cache limpa a sessão local', async () => {
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        queryClient.setQueryData(classroomsQueryOptions.queryKey, []);
        response = () => new ApiError(401, 'Sessão expirada');

        expect(await queryClient.query({ ...meQueryOptions, staleTime: 0 })).toBeNull();
        expect(queryClient.getQueryData(classroomsQueryOptions.queryKey)).toBeUndefined();
    });

    test('credenciais rejeitadas no login não limpam os dados da conta', async () => {
        response = () => new ApiError(401, 'Senha inválida');
        const { result, queryClient } = renderHook(() => useLogin());
        queryClient.setQueryData(classroomsQueryOptions.queryKey, []);

        await dom.testing.act(() =>
            result.current
                .mutateAsync({ body: { registration: user.registration, password: 'errada' } })
                .catch(noop)
        );

        await dom.testing.waitFor(() =>
            expect(result.current.error).toMatchObject({ status: 401 })
        );
        expect(queryClient.getQueryData(classroomsQueryOptions.queryKey)).toEqual([]);
    });

    test('logout encerra na API, avisa quem chamou antes de limpar a conta', async () => {
        const reset = spyOn(posthog, 'reset').mockImplementation(noop);
        let contaAoSair: unknown;
        const { result, queryClient } = renderHook(() =>
            useLogout(() => (contaAoSair = queryClient.getQueryData(meQueryOptions.queryKey)))
        );
        queryClient.setQueryData(classroomsQueryOptions.queryKey, []);

        await dom.testing.act(() => result.current.mutateAsync({}));

        expect(paths()).toEqual(['DELETE /api/auth/sigaa']);
        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull();
        expect(queryClient.getQueryState(classroomsQueryOptions.queryKey)).toBeUndefined();
        expect(reset).toHaveBeenCalledTimes(1);
        expect(contaAoSair).toEqual(user);
        reset.mockRestore();
    });

    test('logout que falha mantém a sessão', async () => {
        response = () => new ApiError(502, 'SIGAA is unavailable');
        const { result, queryClient } = renderHook(() => useLogout());

        await dom.testing.act(() => result.current.mutateAsync({}).catch(noop));

        expect(queryClient.getQueryData(meQueryOptions.queryKey)).not.toBeNull();
    });

    // a renovação é lembrada por matrícula no módulo: cada teste usa uma
    test('renovação recupera a matriz após o primeiro histórico', async () => {
        const registration = '251000020';
        response = () =>
            Response.json(
                requests.length === 2 ? { ...user, registration, curriculum_sigaa_id: 7 } : {}
            );
        const { queryClient } = renderHook(() => useSessionRefresh(), registration, {
            ...user,
            transcript_synced_at: null
        });
        await dom.testing.waitFor(() =>
            expect(queryClient.getQueryData(meQueryOptions.queryKey)?.curriculum_sigaa_id).toBe(7)
        );
        expect(paths()).toEqual(['POST /api/auth/sigaa/refresh', 'GET /api/me']);
        expect(requests[1].headers.get('Cache-Control')).toBe('max-age=604800');
    });

    test('renova a sessão uma vez por matrícula', async () => {
        const { rerender, unmount } = renderHook(() => useSessionRefresh(), '251000001');
        rerender();
        unmount();
        renderHook(() => useSessionRefresh(), '251000001');

        await dom.testing.waitFor(() => expect(requests).toHaveLength(1));
        expect(paths()).toEqual(['POST /api/auth/sigaa/refresh']);
    });

    test('renova de novo após sair e entrar com a mesma matrícula', async () => {
        const registration = '251000006';
        const { queryClient, unmount } = renderHook(() => useSessionRefresh(), registration);
        await dom.testing.waitFor(() => expect(requests).toHaveLength(1));
        unmount();
        await clearSession(queryClient);

        renderHook(() => useSessionRefresh(), registration);

        await dom.testing.waitFor(() => expect(requests).toHaveLength(2));
    });

    test('renovação recusada encerra a sessão local', async () => {
        response = () => new ApiError(401, 'Invalid credentials');
        const { queryClient } = renderHook(() => useSessionRefresh(), '251000002');

        await dom.testing.waitFor(() =>
            expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull()
        );
    });

    test('renovação que falha por outro motivo mantém a sessão', async () => {
        response = () => new ApiError(502, 'SIGAA is unavailable');
        const { queryClient } = renderHook(() => useSessionRefresh(), '251000003');

        await dom.testing.waitFor(() => expect(requests).toHaveLength(1));
        await Promise.resolve();
        expect(queryClient.getQueryData(meQueryOptions.queryKey)).not.toBeNull();
    });

    test('offline não tenta renovar', () => {
        onlineManager.setOnline(false);
        renderHook(() => useSessionRefresh(), '251000004');

        expect(requests).toHaveLength(0);
    });

    test('avisa as outras abas para descartarem a conta', async () => {
        const otherTab = new BroadcastChannel('followw:session');
        const received = new Promise((resolve) => {
            otherTab.addEventListener('message', (event) => resolve(event.data), { once: true });
        });
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, user);
        await clearSession(queryClient);
        expect(await received).toBe('ended');
        otherTab.close();
    });

    test('sem sessão ativa não ecoa o aviso para as outras abas', async () => {
        const otherTab = new BroadcastChannel('followw:session');
        let received = false;
        otherTab.addEventListener('message', () => (received = true));
        const { queryClient } = getContext();
        queryClient.setQueryData(meQueryOptions.queryKey, null);
        await clearSession(queryClient);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(received).toBe(false);
        otherTab.close();
    });

    test('sessão encerrada em outra aba é encerrada nesta também', async () => {
        const reset = spyOn(posthog, 'reset').mockImplementation(noop);
        const { queryClient } = renderHook(() => useSessionEndedElsewhere());
        queryClient.setQueryData(classroomsQueryOptions.queryKey, []);
        const otherTab = new BroadcastChannel('followw:session');
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel não tem origem
        otherTab.postMessage('ended');
        otherTab.close();

        await dom.testing.waitFor(() =>
            expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull()
        );
        expect(queryClient.getQueryState(classroomsQueryOptions.queryKey)).toBeUndefined();
        expect(requests).toHaveLength(0);
        expect(reset).toHaveBeenCalledTimes(1);
        reset.mockRestore();
    });

    test('página de exclusão não consulta nem renova o perfil em segundo plano', () => {
        renderHook(() => useSessionRefresh(false), '251000007');
        expect(requests).toHaveLength(0);
    });
});
