import {
    allClassroomsQueryOptions,
    classroomMembersQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider
} from '@tanstack/react-router';
import { NuqsAdapter } from 'nuqs/adapters/tanstack-router';

import { Sidebar } from '#/components/Sidebar';
import { parseRouterSearch, stringifyRouterSearch } from '#/lib/search-params';
import { meQueryOptions, type UserProfile } from '#/queries/me';
import { Route as ClassroomRoute } from '#/routes/_app/turmas_.$id';

import { desktopClassrooms, desktopUser } from '../../helpers/desktop-page';

const olderClassrooms = ['a', 'b', 'c'].map((id) =>
    Object.assign({}, desktopClassrooms[0], { id })
);

// sidebar ao lado da página real da turma, com a aba de participantes já carregada
export function sidebarPage(url: string, user: UserProfile | null = desktopUser) {
    const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    });
    client.setQueryData(meQueryOptions.queryKey, user);
    client.setQueryData(allClassroomsQueryOptions.queryKey, [
        ...desktopClassrooms,
        ...olderClassrooms
    ]);
    for (const { id } of desktopClassrooms) {
        client.setQueryData(classroomMembersQueryOptions(id).queryKey, {
            professors: [],
            monitors: [],
            students: []
        });
    }
    const root = createRootRoute();
    const app = createRoute({
        getParentRoute: () => root,
        id: '_app',
        component: () => (
            <NuqsAdapter>
                <Sidebar />
                <Outlet />
            </NuqsAdapter>
        )
    });
    const home = createRoute({ getParentRoute: () => app, path: '/', component: () => null });
    const classroom = createRoute({
        getParentRoute: () => app,
        path: 'turmas/$id',
        component: ClassroomRoute.options.component,
        validateSearch: ClassroomRoute.options.validateSearch
    });
    // mesmo id da rota real (`/_app/turmas_/$id`), como no routeTree gerado
    Object.assign(classroom.options, { id: 'turmas_/$id' });
    const router = createRouter({
        routeTree: root.addChildren([app.addChildren([home, classroom])]),
        history: createMemoryHistory({ initialEntries: [url] }),
        parseSearch: parseRouterSearch,
        stringifySearch: stringifyRouterSearch
    });
    return {
        client,
        router,
        element: (
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        )
    };
}
