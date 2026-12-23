import type { PlannedClass } from '@followw/core/lib/planned-schedule.ts';
import type { Middleware } from 'openapi-fetch';

import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { apiClient } from '@followw/core/queries/client.ts';
import { vacationReceiptOptions } from '@followw/core/queries/enrollments.ts';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, setSystemTime } from 'bun:test';

import { DesktopContext } from '#/components/DesktopContext';
import { getContext } from '#/integrations/tanstack-query/root-provider';
import { plannedSchedule } from '#/lib/planned-schedule';
import { meQueryOptions } from '#/queries/me';

import { mockBrowserLayoutEffect } from '../../helpers/base-ui';
import { useDom } from '../../helpers/dom';
import { classroom, subject, user } from './helpers';

const dom = useDom();
let SchedulePreview: typeof import('#/components/schedule/SchedulePreview').SchedulePreview;
let restore: () => Promise<void>;
let activeClient: ReturnType<typeof getContext>['queryClient'] | undefined;
const middleware: Middleware = {
    onRequest({ request }) {
        if (new URL(request.url).pathname === '/api/me/enrollments/vacation')
            return Response.json({ semester: '2026.4', classrooms: [] });
        return undefined;
    }
};

beforeAll(async () => {
    restore = await mockBrowserLayoutEffect();
    ({ SchedulePreview } = await import('#/components/schedule/SchedulePreview'));
});
afterAll(() => restore());
beforeEach(() => {
    setSystemTime(new Date('2026-12-23T12:00:00-03:00'));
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

const planned: PlannedClass = {
    ...classroom,
    semester: '2026.4',
    code: subject.code,
    name: subject.name ?? '',
    hours: 60
};

test('não oferece matrícula a quem não está ativo, mas mantém a grade', async () => {
    const { queryClient } = getContext();
    activeClient = queryClient;
    queryClient.setQueryData(meQueryOptions.queryKey, { ...user, status: 'canceled' });
    queryClient.setQueryData(allClassroomsQueryOptions.queryKey, []);
    queryClient.setQueryData(vacationReceiptOptions.queryKey, {
        semester: '2026.4',
        classrooms: []
    });
    plannedSchedule.set([planned]);
    const view = dom.testing.render(
        <QueryClientProvider client={queryClient}>
            <DesktopContext value={false}>
                <SchedulePreview />
            </DesktopContext>
        </QueryClientProvider>
    );

    expect(await view.findByRole('button', { name: 'Ver grade' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Fazer matrícula' })).toBeNull();
});
