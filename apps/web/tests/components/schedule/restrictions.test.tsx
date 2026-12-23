import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { vacationRestrictionsOptions } from '@followw/core/queries/enrollments.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { shouldPersistQuery } from '@followw/core/queries/persist.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from 'bun:test';

import { getContext } from '#/integrations/tanstack-query/root-provider';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let AddToSchedule: typeof import('#/components/schedule/AddToSchedule').AddToSchedule;
let restore: () => Promise<void>;
beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ AddToSchedule } = await import('#/components/schedule/AddToSchedule'));
});
afterAll(() => restore());

const RESTRICTED = 'Reservada para outras matrizes: FGA0108, turma 01';
let activeClient: ReturnType<typeof getContext>['queryClient'] | undefined;
let requests = 0;
let respond: () => Response;
const middleware: Middleware = {
    onRequest({ request }) {
        if (!request.url.endsWith('/vacation/restrictions')) return undefined;
        requests += 1;
        return respond();
    }
};
beforeEach(() => {
    requests = 0;
    respond = () => Response.json([{ code: 'FGA0108', number: '1', semester: '2026.4' }]);
    setSystemTime(new Date('2026-12-23T08:00:00-03:00'));
    apiClient.use(middleware);
});
afterEach(() => {
    setSystemTime();
    dom.testing.cleanup();
    apiClient.eject(middleware);
    activeClient?.clear();
    activeClient = undefined;
    plannedSchedule.clear();
});

function setup() {
    const { queryClient } = getContext();
    activeClient = queryClient;
    queryClient.setQueryData(meQueryOptions.queryKey, user);
    queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
    const open = () =>
        dom.testing.render(
            <QueryClientProvider client={queryClient}>
                {['01', '02'].map((number) => (
                    <AddToSchedule
                        key={number}
                        subject={subject}
                        classroom={{ ...classroom, number, semester: '2026.4' }}
                    />
                ))}
            </QueryClientProvider>
        );
    return { queryClient, open };
}

test('bloqueia só a turma de férias reservada para outras matrizes', async () => {
    const view = setup().open();
    expect((await view.findByRole('button', { name: RESTRICTED })).hasAttribute('disabled')).toBe(
        true
    );
    expect(view.queryByRole('button', { name: /Adicionar.*turma 01/ })).toBeNull();
    expect(view.getByRole('button', { name: /Adicionar.*turma 02/ })).toBeTruthy();
    expect(requests).toBe(1);
});

test('guarda as restrições no navegador e só consulta de novo após 12 horas', async () => {
    const { queryClient, open } = setup();
    const first = open();
    await first.findByRole('button', { name: RESTRICTED });
    const query = queryClient.getQueryCache().find({
        queryKey: vacationRestrictionsOptions.queryKey
    })!;
    expect(shouldPersistQuery(query)).toBe(true);
    first.unmount();

    setSystemTime(new Date('2026-12-23T19:59:00-03:00'));
    const second = open();
    expect(second.getByRole('button', { name: RESTRICTED })).toBeTruthy();
    expect(requests).toBe(1);
    second.unmount();

    setSystemTime(new Date('2026-12-23T20:01:00-03:00'));
    open();
    await dom.testing.waitFor(() => expect(requests).toBe(2));
});

test('falha na consulta não bloqueia as turmas nem repete a cada card', async () => {
    respond = () => {
        throw new ApiError(502, 'SIGAA is unavailable');
    };
    const { queryClient, open } = setup();
    const view = open();
    await dom.testing.waitFor(() =>
        expect(queryClient.getQueryState(vacationRestrictionsOptions.queryKey)?.status).toBe(
            'error'
        )
    );
    expect(view.getAllByRole('button', { name: /Adicionar/ })).toHaveLength(2);
    view.unmount();
    open();
    expect(requests).toBe(1);
});

test('fora da matrícula de férias não consulta restrições', () => {
    setSystemTime(new Date('2026-07-28T12:00:00-03:00'));
    setup().open();
    expect(requests).toBe(0);
});
