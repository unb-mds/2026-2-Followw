import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import {
    credentialsQueryOptions,
    statementQueryOptions
} from '@followw/core/queries/restaurant-account.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import {
    RestaurantAccount,
    StatementDetails,
    StudentCard
} from '#/components/ru/RestaurantAccount';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import { clearSession } from '#/queries/auth';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const NOW = new Date('2026-11-24T15:00:00Z');

describe('RestaurantAccount', () => {
    beforeEach(() => setSystemTime(NOW));
    afterEach(() => setSystemTime());

    test.each([false, true])(
        'processamento do RU avisa sem repetir a consulta (cache=%s)',
        async (cached) => {
            const registration = '202622222';
            const { queryClient: client } = getContext();
            const statement = statementQueryOptions(registration);
            const onRequest = mock(() => {
                throw new ApiError(409, 'Processando');
            });
            const middleware: Middleware = { onRequest };
            client.setQueryData(credentialsQueryOptions(registration).queryKey, {
                token: 'qr',
                valid_until: '2027-03-01'
            });
            if (cached)
                client.setQueryData(
                    statement.queryKey,
                    { balance: '15.00', group: 2, entries: [] },
                    { updatedAt: 1 }
                );
            apiClient.use(middleware);
            try {
                const view = dom.testing.render(
                    <QueryClientProvider client={client}>
                        <RestaurantAccount registration={registration} />
                    </QueryClientProvider>
                );
                expect(await view.findByText(/processamento das matrículas/)).toBeTruthy();
                expect(view.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
                if (cached) expect(view.getByText(/15,00/)).toBeTruthy();
                expect(onRequest).toHaveBeenCalledTimes(1);
                view.unmount();
            } finally {
                apiClient.eject(middleware);
                client.clear();
            }
        }
    );

    test('atualizar a conta renova o saldo sem recarregar uma carteirinha válida', async () => {
        const registration = '202622222';
        const requests: string[] = [];
        const middleware: Middleware = {
            onRequest: ({ request }) => {
                const { pathname } = new URL(request.url);
                requests.push(pathname);
                if (pathname === '/api/me/ru-token') {
                    return Response.json({ token: 'novo-qr', valid_until: '2027-03-01' });
                }
                return Response.json({ balance: '15.00', group: 2, entries: [] });
            }
        };
        apiClient.use(middleware);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        try {
            const validCard = { token: 'qr-valido', valid_until: '2027-03-01' };
            client.setQueryData(statementQueryOptions(registration).queryKey, {
                balance: '10.00',
                group: 2,
                entries: []
            });
            client.setQueryData(credentialsQueryOptions(registration).queryKey, validCard);

            const view = dom.testing.render(
                <QueryClientProvider client={client}>
                    <RestaurantAccount registration={registration} />
                </QueryClientProvider>
            );
            dom.testing.fireEvent.click(view.getByRole('button', { name: 'Atualizar' }));
            await dom.testing.waitFor(() => expect(requests).toContain('/api/me/ru-statement'));
            expect(requests).not.toContain('/api/me/ru-token');
            expect(client.getQueryData(credentialsQueryOptions(registration).queryKey)).toEqual(
                validCard
            );
            view.unmount();

            requests.length = 0;
            client.setQueryData(credentialsQueryOptions(registration).queryKey, {
                token: 'qr-vencido',
                valid_until: '2026-03-01'
            });
            const expiredView = dom.testing.render(
                <QueryClientProvider client={client}>
                    <RestaurantAccount registration={registration} />
                </QueryClientProvider>
            );
            dom.testing.fireEvent.click(expiredView.getByRole('button', { name: 'Atualizar' }));
            await dom.testing.waitFor(() => expect(requests).toContain('/api/me/ru-token'));
            expiredView.unmount();
        } finally {
            await clearSession(client);
            apiClient.eject(middleware);
        }
    });

    test('oferece botão para abrir o QR code em um drawer sem exibi-lo na página', () => {
        const queryClient = new QueryClient();
        const registration = '202600001';
        queryClient.setQueryData(credentialsQueryOptions(registration).queryKey, {
            token: 'carteirinha-token',
            valid_until: '2026-10-01'
        });

        const markup = renderToStaticMarkup(
            <QueryClientProvider client={queryClient}>
                <RestaurantAccount registration={registration} />
            </QueryClientProvider>
        );

        expect(markup).toMatch(
            /<button\b(?=[^>]*aria-haspopup="dialog")(?=[^>]*aria-label="Ver QR code da carteirinha")[^>]*\bbg-secondary\b[^>]*>/
        );
        expect(markup).toContain('aria-expanded="false"');
        expect(markup).not.toContain('QR code da carteirinha estudantil');
        expect(markup).not.toContain('carteirinha-token');
    });

    test('esconde o rótulo do saldo enquanto o extrato carrega', () => {
        const markup = renderToStaticMarkup(
            <QueryClientProvider client={new QueryClient()}>
                <RestaurantAccount registration="202600001" />
            </QueryClientProvider>
        );
        expect(markup).toContain('Carregando saldo e extrato');
        expect(markup).not.toContain('Saldo disponível');
    });

    test('consome o pedido ao montar e mantém a carteirinha aberta quando chega o saldo', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
        const registration = '202600001';
        const consume = mock(() => {});
        const account = (consumeCardRequest?: () => void) => (
            <QueryClientProvider client={client}>
                <RestaurantAccount
                    registration={registration}
                    consumeCardRequest={consumeCardRequest}
                />
            </QueryClientProvider>
        );
        const { render, act, waitFor } = dom.testing;
        const view = render(account(consume));
        const cardButton = () => view.getByLabelText('Ver QR code da carteirinha');
        expect(consume).toHaveBeenCalledTimes(1);
        expect(cardButton().getAttribute('aria-expanded')).toBe('true');

        view.rerender(account());
        await act(async () => {
            client.setQueryData(statementQueryOptions(registration).queryKey, {
                balance: '12.50',
                group: 2,
                entries: []
            });
        });
        await waitFor(() => {
            expect(view.getByText('Saldo disponível')).toBeDefined();
            expect(cardButton().getAttribute('aria-expanded')).toBe('true');
        });
        expect(consume).toHaveBeenCalledTimes(1);
    });
});

describe('StatementDetails', () => {
    test('deixa o saldo em vermelho quando não paga a refeição atual ou próxima', () => {
        const markup = renderToStaticMarkup(
            <StatementDetails
                now={{ date: '2026-10-05', weekday: 1, time: '09:30' }}
                statement={{ balance: '4.49', group: 2, entries: [] }}
            />
        );
        expect(markup).toContain('text-destructive');
    });

    test('usa os preços do Grupo 4 para o saldo insuficiente', () => {
        const markup = renderToStaticMarkup(
            <StatementDetails
                now={{ date: '2026-10-05', weekday: 1, time: '08:00' }}
                statement={{ balance: '1.00', group: 4, entries: [] }}
            />
        );
        expect(markup).toContain('text-destructive');
    });

    test.each([
        { balance: '-1.00', group: 1 },
        { balance: '4.50', group: 2 },
        { balance: '2.50', group: 4 },
        { balance: '0.00', group: null }
    ] as const)(
        'não destaca o saldo com isenção, saldo suficiente ou dados ausentes: %j',
        (account) => {
            const markup = renderToStaticMarkup(
                <StatementDetails
                    now={{ date: '2026-10-05', weekday: 1, time: '12:00' }}
                    statement={{ ...account, entries: [] }}
                />
            );
            expect(markup).not.toContain('text-destructive');
        }
    );

    test.each([
        ['Grupo 1 Almoço', 'Almoço'],
        ['Grupo2 Jantar', 'Jantar'],
        ['GRUPO 3 Café da manhã', 'Café da manhã'],
        ['Recarga', 'Recarga']
    ])('exibe apenas a refeição em %s', (description, label) => {
        const markup = renderToStaticMarkup(
            <StatementDetails
                statement={{
                    balance: '10.00',
                    group: 2,
                    entries: [
                        {
                            occurred_at: '2026-10-05T12:00:00-03:00',
                            description,
                            amount: '-5.20'
                        }
                    ]
                }}
            />
        );
        expect(markup).toContain(`>${label}</p>`);
    });

    test('mostra saldo zero, grupo e extrato com débitos e créditos', () => {
        const markup = renderToStaticMarkup(
            <StatementDetails
                statement={{
                    balance: '0.00',
                    group: 2,
                    entries: [
                        {
                            occurred_at: '2026-10-05T12:00:00-03:00',
                            description: 'Almoço',
                            amount: '-5.20'
                        },
                        {
                            occurred_at: '2026-10-05T09:00:00-03:00',
                            description: 'Recarga',
                            amount: '20.00'
                        }
                    ]
                }}
            />
        );
        expect(markup).toContain('0,00');
        expect(markup).toContain('Almoço');
        expect(markup).toContain('-R$');
        expect(markup).toContain('5,20');
        expect(markup).toContain('20,00');
        expect(markup).toContain('05/10/2026, 12:00');
        expect(markup).toMatch(/text-destructive[^>]*>-R\$\s5,20/);
        expect(markup).toMatch(/text-success[^>]*>R\$\s20,00/);
    });

    test('mostra saldo zerado sem grupo e extrato vazio', () => {
        const markup = renderToStaticMarkup(
            <StatementDetails statement={{ balance: '0.00', group: null, entries: [] }} />
        );
        expect(markup).toMatch(/R\$\s0,00/);
        expect(markup).toContain('Nenhuma movimentação');
    });
});

describe('StudentCard', () => {
    const credentials = { token: 'carteirinha-token', valid_until: '2026-10-01' };

    test('gera QR code local em SVG durante todo o mês de validade', () => {
        const markup = renderToStaticMarkup(
            <StudentCard credentials={credentials} date="2026-10-31" />
        );
        expect(markup).toContain('<svg');
        expect(markup).toContain('QR code da carteirinha estudantil');
        expect(markup).toContain('outubro de 2026');
        expect(markup).not.toContain('<img');
    });

    test('mostra aviso no lugar de QR code vencido', () => {
        const markup = renderToStaticMarkup(
            <StudentCard credentials={credentials} date="2026-11-01" />
        );
        expect(markup).toContain('Carteirinha vencida');
        expect(markup).not.toContain('<svg');
    });
});
