import { allClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { completedSubjectsQueryOptions } from '@followw/core/queries/completed-subjects.ts';
import { courseQueryOptions } from '@followw/core/queries/courses.ts';
import { curriculumQueryOptions } from '@followw/core/queries/curriculum.ts';
import { curriculum } from '@followw/core/tests/helpers/curriculum.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider
} from '@tanstack/react-router';
import { expect, test } from 'bun:test';
import { NuqsAdapter } from 'nuqs/adapters/tanstack-router';

import type { UserProfile } from '#/queries/me';

import { validateFlowSearch } from '#/lib/curriculum/navigation';
import { meQueryOptions } from '#/queries/me';
import { Route } from '#/routes/_app/cursos.$id';

import { useDom } from '../helpers/dom';

const dom = useDom();
const course = {
    id: 42,
    name: 'CURSO TESTE',
    shift: null,
    sigaa_id: 42,
    degree: null,
    unit: { id: 1, name: 'Unidade', code: 'UNI' }
};
const entrySemester = '2026.2';
const user: UserProfile = {
    name: 'Discente',
    registration: '1',
    photo: null,
    bio: null,
    unit: null,
    course,
    entry_semester: entrySemester,
    integralization: null,
    workload: null,
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

function makeRouter(url: string) {
    const root = createRootRoute({
        component: () => (
            <NuqsAdapter>
                <Outlet />
            </NuqsAdapter>
        )
    });
    const app = createRoute({ getParentRoute: () => root, id: '_app' });
    const route = createRoute({
        getParentRoute: () => app,
        path: '/cursos/$id',
        params: Route.options.params,
        component: Route.options.component,
        validateSearch: validateFlowSearch
    });

    return createRouter({
        routeTree: root.addChildren([app.addChildren([route])]),
        history: createMemoryHistory({ initialEntries: [url] })
    });
}

test('usa os dados do SIGAA na matriz oficial e estima somente nas demais', async () => {
    const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    const matrix = curriculum({
        sigaa_id: 1,
        code: '01',
        matrix: 'Curso Teste',
        course_id: course.id,
        entry_semester: entrySemester,
        valid_from: entrySemester,
        shift: null,
        total_workload: 90,
        required_workload: 90,
        optional_min_workload: 0,
        complementary_min_workload: 0,
        elective_max_workload: 0,
        periods: [{ period: 1, subjects: [{ code: 'A', name: 'Base', hours: 60 }] }]
    });
    client.setQueryData(meQueryOptions.queryKey, {
        ...user,
        curriculum_sigaa_id: 1,
        integralization: 33,
        workload: {
            total: 90,
            pending_mandatory: 60,
            pending_optional: 0,
            pending_complementary: 0,
            mandatory: 90,
            optional: 0,
            complementary: 0
        }
    });
    client.setQueryData(courseQueryOptions(course.id).queryKey, course);
    client.setQueryData(allClassroomsQueryOptions.queryKey, []);
    client.setQueryData(completedSubjectsQueryOptions.queryKey, {
        A: { status: 'fulfilled', hours: 60 }
    });
    client.setQueryData(curriculumQueryOptions(course.id, entrySemester, 1).queryKey, matrix);
    client.setQueryData(curriculumQueryOptions(course.id, entrySemester, 2).queryKey, {
        ...matrix,
        sigaa_id: 2,
        active: false,
        total_workload: 120,
        required_workload: 120
    });
    const router = makeRouter('/cursos/42');
    await router.load();
    try {
        const page = dom.testing.render(
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        );
        expect(page.getByText('Integralização no SIGAA: 30h de 90h · 33%')).toBeTruthy();
        await dom.testing.act(() =>
            router.navigate({ to: '/cursos/$id', params: { id: course.id }, search: { matrix: 2 } })
        );
        expect(page.getByText('Integralização estimada: 60h de 120h (50%)')).toBeTruthy();
        expect(page.queryByText('Integralização no SIGAA: 30h de 90h · 33%')).toBeNull();
        await dom.testing.act(() =>
            router.navigate({ to: '/cursos/$id', params: { id: course.id }, search: { matrix: 1 } })
        );
        expect(page.getByText('Integralização no SIGAA: 30h de 90h · 33%')).toBeTruthy();
    } finally {
        dom.testing.cleanup();
        client.clear();
    }
});
