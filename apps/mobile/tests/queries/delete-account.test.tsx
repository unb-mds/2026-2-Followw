import { meQueryOptions } from '@followw/core/queries/me.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useDeleteAccountData } from '@/queries/auth';

import { fakeApi } from '../fakes';

jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true }) }));
jest.mock('@/lib/analytics', () => ({
    useAnalytics: () => ({ capture: jest.fn(), reset: jest.fn() })
}));

const user = { registration: '251000000', name: 'Aluno' };

function setup(respond: () => Response) {
    const queryClient = new QueryClient();
    queryClient.setQueryData(meQueryOptions.queryKey, user as never);
    const events: string[] = [];
    const { api, eject } = fakeApi(respond);
    const hook = renderHook(
        () =>
            useDeleteAccountData(() => {
                events.push(
                    `apagado com sessão: ${Boolean(queryClient.getQueryData(meQueryOptions.queryKey))}`
                );
            }),
        {
            wrapper: ({ children }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            )
        }
    );
    return { api, eject, hook, queryClient, events };
}

describe('exclusão dos dados da conta', () => {
    test('exclui pela API, avisa antes de limpar e encerra a sessão local', async () => {
        const { api, eject, hook, queryClient, events } = setup(
            () => new Response(null, { status: 204 })
        );
        const { result } = await hook;

        await act(async () => result.current.mutate({}));

        await waitFor(() => expect(queryClient.getQueryData(meQueryOptions.queryKey)).toBeNull());
        expect(
            api.requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)
        ).toEqual(['DELETE /api/me/data']);
        expect(events).toEqual(['apagado com sessão: true']);
        eject();
    });

    test('falha da API mantém a sessão e não avisa a exclusão', async () => {
        const { eject, hook, queryClient, events } = setup(() =>
            Response.json({ detail: 'erro' }, { status: 500 })
        );
        const { result } = await hook;

        await act(async () => result.current.mutate({}));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(queryClient.getQueryData(meQueryOptions.queryKey)).toEqual(user);
        expect(events).toEqual([]);
        eject();
    });
});
