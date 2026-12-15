import type { Classroom } from '@followw/core/queries/classrooms.ts';

import {
    refreshAcademicCalendar,
    useCalendarFeed
} from '@followw/core/queries/academic-calendar.ts';
import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { fakeApi } from '../fakes';

const classroom: Classroom = {
    id: 'turma-1',
    sigaa_id: 1,
    number: '1',
    semester: '2026.2',
    current: true,
    subject: { code: 'CIC0004', name: 'Algoritmos' },
    professors: []
};

describe('atualização do calendário acadêmico', () => {
    let eject: () => void;
    afterEach(() => eject());

    test('puxar para atualizar recarrega turmas e também o feed de avaliações', async () => {
        const { api, eject: stop } = fakeApi((request) => {
            const path = new URL(request.url).pathname;
            if (path === '/api/posts/calendar')
                return Response.json({ items: { 'turma-1': [] }, updating: false });
            return Response.json([classroom]);
        });
        eject = stop;

        const client = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: Infinity } }
        });
        client.setQueryData(allClassroomsQueryOptions.queryKey, [classroom]);
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        );

        await renderHook(() => useCalendarFeed(['turma-1']), { wrapper });
        await waitFor(() =>
            expect(
                api.requests.some((req) => new URL(req.url).pathname === '/api/posts/calendar')
            ).toBe(true)
        );
        const before = api.requests.length;

        await act(async () => {
            await refreshAcademicCalendar(client);
        });

        const refreshedPaths = api.requests.slice(before).map((req) => new URL(req.url).pathname);
        expect(refreshedPaths).toContain('/api/classrooms');
        expect(refreshedPaths).toContain('/api/posts/calendar');
    });
});
