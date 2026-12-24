import type { InstitutionalEvaluation } from '@followw/core/queries/institutional-evaluations.ts';
import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { evaluationsQueryOptions } from '@followw/core/queries/institutional-evaluations.ts';
import { questionnaire } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { afterEach, expect, test } from 'bun:test';

import { meQueryOptions } from '#/queries/me';
import { routeTree } from '#/routeTree.gen';

import { evaluationUser } from '../../components/institutional-evaluation/helpers';
import { useDom } from '../../helpers/dom';

const dom = useDom();
let middleware: Middleware;
let client: QueryClient;

afterEach(() => {
    dom.testing.cleanup();
    client.clear();
    apiClient.eject(middleware);
});

async function renderConfirmation(answered: boolean, refusal?: string) {
    const requests: string[] = [];
    middleware = {
        onRequest: ({ request }) => {
            const path = new URL(request.url).pathname;
            requests.push(path);
            if (path.endsWith('/announcements')) return Response.json([]);
            if (path.endsWith('/institutional-evaluations/7')) {
                if (refusal) throw new ApiError(404, refusal);
                throw new ApiError(409, 'Avaliação já respondida.');
            }
            return Response.json({});
        }
    };
    apiClient.use(middleware);
    client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    client.setQueryData(meQueryOptions.queryKey, evaluationUser);
    client.setQueryData(evaluationsQueryOptions.queryKey, [
        { ...questionnaire().evaluation, answered }
    ]);
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: ['/avaliacao-institucional/7'] }),
        context: { queryClient: client }
    });
    await router.load();
    const page = dom.testing.renderDocument(
        <QueryClientProvider client={client}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    );
    await page.findByText(refusal ?? 'Esta avaliação já foi respondida.');
    return { page, requests };
}

test('acesso direto mostra a recusa do SIGAA sem oferecer reenvio', async () => {
    const { page } = await renderConfirmation(
        false,
        'Somente discentes de graduação ativos podem preencher a Avaliação Institucional.'
    );
    expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeTruthy();
    expect(page.queryByRole('button', { name: /tentar novamente/i })).toBeNull();
});

test('abre a confirmação do cache sem carregar o formulário e oferece voltar ao início', async () => {
    const { page, requests } = await renderConfirmation(true);
    expect(page.getByRole('link', { name: 'Voltar ao início' }).getAttribute('href')).toBe('/');
    expect(requests.some((path) => path.includes('/institutional-evaluations/7'))).toBe(false);
    expect(page.queryByRole('button', { name: /enviar/i })).toBeNull();
});

test('uma resposta 409 atualiza a lista e exibe a mesma confirmação de conclusão', async () => {
    const { page, requests } = await renderConfirmation(false);
    expect(requests.some((path) => path.endsWith('/institutional-evaluations/7'))).toBe(true);
    expect(
        client.getQueryData<InstitutionalEvaluation[]>(evaluationsQueryOptions.queryKey)?.[0]
            .answered
    ).toBe(true);
    expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeTruthy();
});
