import type { Middleware } from 'openapi-fetch';

import { apiClient } from '@followw/core/queries/client.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import {
    evaluationsQueryOptions,
    questionnaireQueryOptions
} from '@followw/core/queries/institutional-evaluations.ts';
import {
    credentialsQueryOptions,
    statementQueryOptions
} from '@followw/core/queries/restaurant-account.ts';
import { IsRestoringProvider, QueryClientProvider } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRouter,
    RouterContextProvider
} from '@tanstack/react-router';
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';

import { UserDataSection } from '#/components/settings/UserDataSection';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import * as downloads from '#/lib/download';
import { meQueryOptions } from '#/queries/me';

import { useDom } from '../../helpers/dom';

const dom = useDom();
const registration = '251000000';
let client: ReturnType<typeof getContext>['queryClient'];
let save: ReturnType<typeof spyOn<typeof downloads, 'saveFile'>>;
let middleware: Middleware;
let requests: Request[];
let failure: number | undefined;

beforeEach(() => {
    client = getContext().queryClient;
    client.setQueryData<{ registration: string }>(meQueryOptions.queryKey, { registration });
    save = spyOn(downloads, 'saveFile').mockImplementation(() => {});
    requests = [];
    failure = undefined;
    middleware = {
        onRequest: ({ request }) => {
            requests.push(request);
            if (failure) throw new ApiError(failure, 'Falha');
            return Response.json({
                profile: { registration },
                last_deletion_reason: 'privacy',
                last_deletion_comment: 'Prefiro não manter meus dados.',
                exported_at: '2026-12-22T18:00:00Z'
            });
        }
    };
    apiClient.use(middleware);
});
afterEach(() => {
    apiClient.eject(middleware);
    save.mockRestore();
    client.clear();
});

function exportar(restoring = false) {
    const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
    const page = dom.testing.render(
        <QueryClientProvider client={client}>
            <RouterContextProvider router={router}>
                <IsRestoringProvider value={restoring}>
                    <UserDataSection />
                </IsRestoringProvider>
            </RouterContextProvider>
        </QueryClientProvider>
    );
    dom.testing.fireEvent.click(page.getByRole('button', { name: /Exportar meus dados/ }));
    return page;
}

test('aguarda a restauração do cache antes de permitir o download', () => {
    const page = exportar(true);
    expect(page.getByRole('button', { name: /Exportar meus dados/ }).hasAttribute('disabled')).toBe(
        true
    );
    expect(requests).toHaveLength(0);
});

test('baixa o JSON com o extrato da conta e a lista de avaliações, sem carteirinha ou respostas', async () => {
    const statement = { balance: '12.50', entries: [] };
    const evaluations = [
        {
            sigaa_id: 7,
            semester: '2026.2',
            title: 'Avaliação',
            respondent_profile: null,
            distance_learning: false,
            response_starts_on: '2026-11-01',
            response_ends_on: '2026-12-01',
            answered: true
        }
    ];
    client.setQueryData(statementQueryOptions(registration).queryKey, statement);
    client.setQueryData(statementQueryOptions('251999999').queryKey, {
        balance: '42.00',
        entries: []
    });
    client.setQueryData(credentialsQueryOptions(registration).queryKey, {
        token: 'SEGREDO',
        valid_until: '2027-01-01'
    });
    client.setQueryData(evaluationsQueryOptions.queryKey, evaluations);
    client.setQueryData<{ answers: string[] }>(questionnaireQueryOptions(7).queryKey, {
        answers: ['SEGREDO']
    });
    exportar();
    await dom.testing.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [blob, name] = save.mock.calls[0];
    expect(name).toBe('followw-dados-251000000-2026-12-22.json');
    expect(blob.type).toBe('application/json;charset=utf-8');
    const json = await blob.text();
    expect(JSON.parse(json)).toMatchObject({
        profile: { registration },
        last_deletion_reason: 'privacy',
        last_deletion_comment: 'Prefiro não manter meus dados.',
        device: { ru_statement: statement, institutional_evaluations: evaluations }
    });
    expect(json).not.toContain('SEGREDO');
    expect(requests.map((r) => [r.method, new URL(r.url).pathname])).toEqual([
        ['GET', '/api/me/data']
    ]);
});

test('avisa sobre a falha sem baixar arquivo e permite tentar novamente', async () => {
    failure = 502;
    const page = exportar();
    expect(await page.findByRole('alert')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    failure = undefined;
    dom.testing.fireEvent.click(page.getByRole('button', { name: /Exportar meus dados/ }));
    await dom.testing.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(JSON.parse(await save.mock.calls[0][0].text()).device).toMatchObject({
        ru_statement: null,
        institutional_evaluations: null
    });
});

test('no limite de exportações, pede para aguardar', async () => {
    failure = 429;
    const page = exportar();
    expect((await page.findByRole('alert')).textContent).toContain('Aguarde um minuto');
    expect(save).not.toHaveBeenCalled();
});

test('uma sessão expirada na exportação limpa o perfil em cache', async () => {
    failure = 401;
    exportar();
    await dom.testing.waitFor(() =>
        expect(client.getQueryData(meQueryOptions.queryKey)).toBeNull()
    );
    expect(save).not.toHaveBeenCalled();
});
